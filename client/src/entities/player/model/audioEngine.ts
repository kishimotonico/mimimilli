// Audio engine: HTML Audio 要素と Web Audio API の低レベル操作。
// React に依存せず、usePlayer フックから useRef で保持して使う。
// 副作用（再生状態・時刻）は callback で通知し、フック側で state/atom に反映する。

import type { AudioEngineError } from "../../../shared/model/audioEngineError";

export type { AudioEngineError } from "../../../shared/model/audioEngineError";

export interface AudioEngineCallbacks {
  onPlay: () => void;
  /** 終端に達した pause は通知しない（onEnded に一本化）。 */
  onPause: () => void;
  /** メタデータが読め、pendingSeekSec の適用が済んだ。 */
  onReady: () => void;
  onTimeUpdate: (time: number) => void;
  /** ファイル全体長が判明した時点で発火する。登録トラックは DTO の durationSec を使うため無視する。 */
  onDurationChange: (duration: number) => void;
  /** トラック再生終了時。自動送りするか、ループするかはフック側が判断する。 */
  onEnded: (looping: boolean) => void;
  onError: (error: AudioEngineError) => void;
}

export interface AudioEngine {
  /**
   * トラックを読み込む。pendingSeekSec > 0 のとき metadata 取得後にシークする。
   * 再生するかどうかは autoplay が決める（controller の状態機械が宣言する再生意図）。
   */
  load: (
    url: string,
    opts: {
      playbackRate: number;
      startSec?: number;
      pendingSeekSec?: number;
      autoplay: boolean;
    },
  ) => () => void; // クリーンアップ関数を返す
  play: () => void;
  pause: () => void;
  seek: (time: number) => void;
  setVolume: (vol: number) => void; // 0-100
  setPlaybackRate: (rate: number) => void;
  setChannelSwap: (enabled: boolean) => void;
  resumeAudioContext: () => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  /** 既に再生中（play()を呼んでもplayイベントが再発火しない）かどうか。 */
  isPlaying: () => boolean;
  destroy: () => void;
}

export function createAudioEngine(
  initialVolume: number, // 0-100
  callbacks: AudioEngineCallbacks,
): AudioEngine {
  const audio = new Audio();
  audio.volume = initialVolume / 100;

  // Web Audio API ノード（チャンネルスワップ機能用。遅延初期化）
  let audioCtx: AudioContext | null = null;
  let sourceNode: MediaElementAudioSourceNode | null = null;
  let splitterNode: ChannelSplitterNode | null = null;
  let mergerNode: ChannelMergerNode | null = null;
  let channelSwapEnabled = false;

  // load/play の世代トークン。トラック切替後に古い play() Promise や media error が届いても無視する。
  let loadGeneration = 0;
  let playToken = 0;
  let loadErrorCleanup: (() => void) | null = null;

  function invalidatePendingPlay() {
    playToken++;
  }

  // イベントリスナーを登録
  const onPlay = () => callbacks.onPlay();
  const onPause = () => {
    if (!audio.ended) callbacks.onPause();
  };
  const onTimeUpdate = () => callbacks.onTimeUpdate(audio.currentTime);
  const onDurationChange = () => callbacks.onDurationChange(audio.duration || 0);
  const onEnded = () => callbacks.onEnded(false); // ループ判定はフック側

  audio.addEventListener("play", onPlay);
  audio.addEventListener("pause", onPause);
  audio.addEventListener("timeupdate", onTimeUpdate);
  audio.addEventListener("durationchange", onDurationChange);
  audio.addEventListener("ended", onEnded);

  function toPlayError(error: unknown): AudioEngineError {
    if (error instanceof Error) {
      return {
        source: "play",
        name: error.name,
        message: error.message || "音声の再生に失敗しました。",
      };
    }
    if (isErrorLike(error)) {
      return {
        source: "play",
        name: error.name,
        message: error.message || "音声の再生に失敗しました。",
      };
    }
    return {
      source: "play",
      message: typeof error === "string" && error ? error : "音声の再生に失敗しました。",
    };
  }

  function isErrorLike(error: unknown): error is { name?: string; message?: string } {
    return typeof error === "object" && error !== null && ("message" in error || "name" in error);
  }

  function toMediaError(error: MediaError | null): AudioEngineError {
    return {
      source: "media",
      code: error?.code,
      message: error?.message || mediaErrorMessage(error?.code),
    };
  }

  function mediaErrorMessage(code: number | undefined): string {
    switch (code) {
      case 1:
        return "音声の読み込みが中断されました。";
      case 2:
        return "ネットワークエラーにより音声を読み込めませんでした。";
      case 3:
        return "音声データのデコードに失敗しました。";
      case 4:
        return "この音声形式またはURLは再生できません。";
      default:
        return "音声の読み込みに失敗しました。";
    }
  }

  function playAudio() {
    const token = ++playToken;
    audio.play().catch((error: unknown) => {
      if (token !== playToken) return;
      callbacks.onError(toPlayError(error));
    });
  }

  function resumeAudioContext() {
    if (audioCtx?.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
  }

  function setupChannelSwap() {
    if (audioCtx) return; // 済み
    audioCtx = new AudioContext();
    audioCtx.resume().catch(() => {});
    sourceNode = audioCtx.createMediaElementSource(audio);
    splitterNode = audioCtx.createChannelSplitter(2);
    mergerNode = audioCtx.createChannelMerger(2);
    sourceNode.connect(audioCtx.destination); // 初期接続（スワップなし）
  }

  function applyChannelSwapInternal(enabled: boolean) {
    if (!audioCtx || !sourceNode || !splitterNode || !mergerNode) return;
    resumeAudioContext();
    sourceNode.disconnect();
    if (enabled) {
      sourceNode.connect(splitterNode);
      splitterNode.connect(mergerNode, 0, 1); // L → R
      splitterNode.connect(mergerNode, 1, 0); // R → L
      mergerNode.connect(audioCtx.destination);
    } else {
      sourceNode.connect(audioCtx.destination);
    }
  }

  return {
    load(url, opts) {
      loadErrorCleanup?.();
      invalidatePendingPlay();
      const loadGen = ++loadGeneration;

      const onLoadError = () => {
        if (loadGen !== loadGeneration) return;
        const mediaError = audio.error;
        // トラック切替で旧 src の読み込みが中断されたときの MEDIA_ERR_ABORTED は無視する。
        if (mediaError?.code === 1) return;
        callbacks.onError(toMediaError(mediaError));
      };
      audio.addEventListener("error", onLoadError);
      loadErrorCleanup = () => audio.removeEventListener("error", onLoadError);

      audio.src = url;
      audio.playbackRate = opts.playbackRate;

      // pending seek: loadedmetadata / canplay 後にシーク
      let cleaned = false;
      const seekAfterMetadata = () => {
        if (cleaned || !opts.pendingSeekSec) return;
        audio.currentTime = opts.pendingSeekSec;
        audio.removeEventListener("loadedmetadata", seekAfterMetadata);
        audio.removeEventListener("canplay", seekAfterMetadata);
      };

      const notifyReady = () => {
        audio.removeEventListener("loadedmetadata", notifyReady);
        if (cleaned || loadGen !== loadGeneration) return;
        callbacks.onReady();
      };

      if (opts.pendingSeekSec && opts.pendingSeekSec > 0) {
        audio.addEventListener("loadedmetadata", seekAfterMetadata, { once: true });
        audio.addEventListener("canplay", seekAfterMetadata, { once: true });
        // readyState が既に HAVE_METADATA 以上なら即時シーク
        if (audio.readyState >= HTMLMediaElement.HAVE_METADATA) {
          seekAfterMetadata();
        }
      } else if (opts.startSec !== undefined) {
        audio.currentTime = opts.startSec;
      }
      // seekAfterMetadata より後に登録し、シーク適用後に ready を通知する。
      audio.addEventListener("loadedmetadata", notifyReady);

      resumeAudioContext();
      if (opts.autoplay) playAudio();

      return () => {
        cleaned = true;
        audio.removeEventListener("loadedmetadata", notifyReady);
        loadErrorCleanup?.();
        loadErrorCleanup = null;
        audio.removeEventListener("loadedmetadata", seekAfterMetadata);
        audio.removeEventListener("canplay", seekAfterMetadata);
      };
    },

    play() {
      resumeAudioContext();
      playAudio();
    },

    pause() {
      audio.pause();
    },

    seek(time) {
      audio.currentTime = time;
    },

    setVolume(vol) {
      audio.volume = Math.max(0, Math.min(100, vol)) / 100;
    },

    setPlaybackRate(rate) {
      audio.playbackRate = rate;
    },

    setChannelSwap(enabled) {
      channelSwapEnabled = enabled;
      if (!audioCtx) {
        if (enabled) {
          setupChannelSwap();
          // setup は同期なので即時適用
          applyChannelSwapInternal(enabled);
        }
        return;
      }
      applyChannelSwapInternal(enabled);
    },

    resumeAudioContext,

    getCurrentTime: () => audio.currentTime,
    getDuration: () => audio.duration || 0,
    isPlaying: () => !audio.paused,

    destroy() {
      loadErrorCleanup?.();
      loadErrorCleanup = null;
      invalidatePendingPlay();
      audio.pause();
      audio.src = "";
      audio.removeEventListener("play", onPlay);
      audio.removeEventListener("pause", onPause);
      audio.removeEventListener("timeupdate", onTimeUpdate);
      audio.removeEventListener("durationchange", onDurationChange);
      audio.removeEventListener("ended", onEnded);
      audioCtx?.close().catch(() => {});
      // channelSwapEnabled は GC に任せる
      void channelSwapEnabled;
    },
  };
}
