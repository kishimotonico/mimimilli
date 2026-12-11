import type { Work, WorkspacePath } from "@mimimilli/shared";
import type { AudioEngine, AudioEngineCallbacks } from "./audioEngine";
import type { LoadedTrack } from "./entryResolution";
import type { EngineCommand, PlaybackCommand, PlaybackEvent, PlaybackInput } from "./playbackIO";
import { transition } from "./playbackMachine";
import {
  createPlaybackSettingsStore,
  type PlaybackSettings,
  type PlaybackSettingsListener,
} from "./playbackSettings";
import { initialPlaybackState, loadedOf, type PlaybackState } from "./playbackState";
import { createPlayRequestGuard } from "./playRequestGuard";
import {
  planFiles,
  planWholeWork,
  trackRowTarget,
  wholeWorkEntries,
  type EntryId,
  type Queue,
  type QueueEntry,
  type RepeatMode,
  type WholeWorkStart,
} from "./queue";

const DETAIL_CONCURRENCY = 4;
const DETAIL_TIMEOUT_MS = 15_000;

export interface PlaybackServiceDeps {
  createEngine: (callbacks: AudioEngineCallbacks, settings: PlaybackSettings) => AudioEngine;
  audioUrlOf: (track: LoadedTrack) => string;
  /** 再生準備の API を呼び、詳細キャッシュへ書く */
  prepareWork: (workId: string) => Promise<Work>;
  /** キューへ入れるときの展開用。構成とトラックだけが要るので、準備（実ファイルの確認）はしない詳細の取得 */
  loadWorkDetail: (workId: string) => Promise<Work>;
  /** 詳細の取得を待つ上限。省くと 15 秒 */
  detailTimeoutMs?: number;
  /** 準備の失敗を、作品が無い（灰色で残す）か通信エラー（止めて再試行を待つ）かに分ける */
  classifyPrepareError: (error: unknown) => { reason: "unavailable" | "network"; message: string };
  newId: () => string;
  /** 起動時の音量・速度・左右の入れ替え */
  settings: PlaybackSettings;
  /** 位置を続きからとして書く間隔 */
  tickIntervalMs: number;
}

export type PlaybackStateListener = (state: PlaybackState, previous: PlaybackState) => void;
export type PlaybackEventListener = (event: PlaybackEvent, state: PlaybackState) => void;

export interface PlayableWork {
  id: string;
  status: Work["status"];
}

export interface EnqueueTrack {
  workId: string;
  trackId: string;
  title: string;
  workTitle: string;
}

export interface PlaybackFile {
  path: WorkspacePath;
  title: string;
}

export interface PlaybackService {
  getState: () => PlaybackState;
  subscribe: (listener: PlaybackStateListener) => () => void;
  subscribeEvents: (listener: PlaybackEventListener) => () => void;
  getSettings: () => PlaybackSettings;
  /** 音量・速度・左右の入れ替えの変更を聞く。再生の状態とは別に流れる */
  subscribeSettings: (listener: PlaybackSettingsListener) => () => void;
  /** 作品のトラック・構成が変わった。その作品の準備の結果を捨てる */
  workChanged: (workId: string) => void;
  /** 準備を済ませ、作品まるごとでキューを置き換えて鳴らす。準備に失敗したら reject する */
  playWork: (work: PlayableWork, start: WholeWorkStart) => Promise<void>;
  /** 作品ページのトラック行。同じまとまりにあればそこへ移り、無ければ作品まるごとで置き換える */
  playTrackRow: (work: PlayableWork, trackId: string) => Promise<void>;
  playFiles: (files: readonly PlaybackFile[], startIndex: number) => void;
  /**
   * 作品まるごとを渡した順にキューへ入れる。詳細（loadWorkDetail）は先に全部取り、取れてから1回で入れる。
   * 前に頼んだ入れ方が済むまで入れないので、取得の速さに関わらず押した順に並ぶ。取れなかった作品は飛ばし、最初の失敗を reject する
   */
  enqueueWorks: (works: readonly PlayableWork[], at: "next" | "end") => Promise<void>;
  /** 単独のトラックの項目として入れる。enqueueWorks と同じ列で順を保つ */
  enqueueTrack: (track: EnqueueTrack, at: "next" | "end") => Promise<void>;
  jumpTo: (entryId: EntryId) => void;
  move: (entryIds: readonly EntryId[], beforeId: EntryId | null) => void;
  /** キューの中の項目を「次に再生」の位置へ動かす */
  moveNext: (entryIds: readonly EntryId[]) => void;
  remove: (entryIds: readonly EntryId[]) => void;
  removeAfterCursor: () => void;
  removeUnplayable: () => void;
  /** 置き換え・停止の直前のキューと入れ替え、一時停止で待つ */
  restorePrevious: () => void;
  /** 起動時の復元用。保存したキューへ戻し、一時停止で待つ。記録は書かず、鳴っている再生の続きからも書かない */
  restore: (queue: Queue, positionSec: number) => void;
  play: () => void;
  pause: () => void;
  togglePlay: () => void;
  stop: () => void;
  /** root の再設定用。キューを空にし、「前のキューに戻す」の控えと取得待ちの追加も捨てる */
  reset: () => void;
  next: () => void;
  previous: () => void;
  seek: (positionSec: number) => void;
  seekRelative: (deltaSec: number) => void;
  setVolume: (volume: number) => void;
  setPlaybackRate: (playbackRate: number) => void;
  setChannelSwap: (enabled: boolean) => void;
  setRepeat: (repeat: RepeatMode) => void;
  /** positionSec を省くと今の位置 */
  setAbPoint: (point: "a" | "b", positionSec?: number) => void;
  clearAb: () => void;
  retry: () => void;
  dismissError: () => void;
  /** engine の今の位置を取り込んでから、続きからを書く出来事を出す */
  flush: (reason: "flush" | "pagehide") => void;
  /** 聞き手が出来事から始めた書き込みを待てるようにする。戻り値で外す */
  registerDrain: (drain: () => Promise<void>) => () => void;
  /** reset のとき、聞き手が持つ未送信を捨てさせる。戻り値で外す */
  registerReset: (onReset: () => void) => () => void;
  /** 今の位置を続きからとして書き、それまでの記録が届くのを待つ */
  flushRecords: () => Promise<void>;
  /** 音を止め、聞き手と engine を手放す。あとから届いた入力は捨てる */
  destroy: () => void;
}

function reportFailure(error: unknown) {
  if (typeof globalThis.reportError === "function") globalThis.reportError(error);
  else console.error(error);
}

export function createPlaybackService(deps: PlaybackServiceDeps): PlaybackService {
  let state = initialPlaybackState();
  const settings = createPlaybackSettingsStore(deps.settings, guarded);
  const stateListeners = new Set<PlaybackStateListener>();
  const eventListeners = new Set<PlaybackEventListener>();
  const drains = new Set<() => Promise<void>>();
  const resetListeners = new Set<() => void>();
  const inbox: PlaybackInput[] = [];
  let draining = false;
  let destroyed = false;
  let engine: AudioEngine | null = null;
  let loadCleanup: (() => void) | null = null;
  let tickTimer: ReturnType<typeof setInterval> | null = null;
  const playRequests = createPlayRequestGuard();

  function ensureEngine(): AudioEngine {
    if (engine) return engine;
    const created = deps.createEngine(
      {
        onPlay: () => dispatch({ type: "audioPlaying" }),
        onPause: () => dispatch({ type: "audioPaused" }),
        onReady: () => dispatch({ type: "audioReady" }),
        onTimeUpdate: (audioSec) => dispatch({ type: "audioTimeChanged", audioSec }),
        onDurationChange: (durationSec) => dispatch({ type: "audioDurationChanged", durationSec }),
        onEnded: () => dispatch({ type: "audioEnded" }),
        onError: (error) => dispatch({ type: "audioFailed", error }),
      },
      settings.get(),
    );
    engine = created;
    return created;
  }

  settings.subscribe((next, previous) => {
    if (!engine) return;
    if (next.volume !== previous.volume) engine.setVolume(next.volume);
    if (next.playbackRate !== previous.playbackRate) engine.setPlaybackRate(next.playbackRate);
    if (next.channelSwap !== previous.channelSwap) engine.setChannelSwap(next.channelSwap);
  });

  function load(command: Extract<EngineCommand, { type: "load" }>) {
    const target = ensureEngine();
    if (command.reusesAsset) {
      target.seek(command.audioSec);
      if (command.autoplay) target.play();
      else target.pause();
      return;
    }
    loadCleanup?.();
    loadCleanup = target.load(deps.audioUrlOf(command.track), {
      playbackRate: settings.get().playbackRate,
      pendingSeekSec: command.audioSec > 0 ? command.audioSec : undefined,
      autoplay: command.autoplay,
    });
  }

  function prepare(workId: string, requestId: number) {
    deps.prepareWork(workId).then(
      (work) => dispatch({ type: "workPrepared", requestId, work }),
      (error: unknown) =>
        dispatch({
          type: "workPrepareFailed",
          requestId,
          workId,
          ...deps.classifyPrepareError(error),
        }),
    );
  }

  function execute(command: PlaybackCommand) {
    switch (command.type) {
      case "load":
        return load(command);
      case "prepareWork":
        return prepare(command.workId, command.requestId);
      case "play":
        return engine?.play();
      case "pause":
        return engine?.pause();
      case "seek":
        return engine?.seek(command.audioSec);
    }
  }

  function updateTicker() {
    const playing = state.phase.kind === "playing";
    if (playing && tickTimer === null) {
      tickTimer = setInterval(() => dispatch({ type: "tick" }), deps.tickIntervalMs);
    } else if (!playing && tickTimer !== null) {
      clearInterval(tickTimer);
      tickTimer = null;
    }
  }

  /** 1つ失敗しても、ほかのコマンド・聞き手と、残りの入力は流しきる */
  function guarded(run: () => void) {
    try {
      run();
    } catch (error) {
      reportFailure(error);
    }
  }

  function process(input: PlaybackInput) {
    const previous = state;
    const result = transition(previous, input);
    state = result.state;
    for (const command of result.commands) guarded(() => execute(command));
    if (state !== previous) {
      updateTicker();
      for (const listener of stateListeners) guarded(() => listener(state, previous));
    }
    for (const event of result.events) {
      for (const listener of eventListeners) guarded(() => listener(event, state));
    }
  }

  function dispatch(input: PlaybackInput) {
    if (destroyed) return;
    inbox.push(input);
    if (draining) return;
    draining = true;
    while (!destroyed) {
      const next = inbox.shift();
      if (!next) break;
      guarded(() => process(next));
    }
    draining = false;
  }

  function updateSettings(patch: Partial<PlaybackSettings>) {
    if (!destroyed) settings.update(patch);
  }

  function syncPosition() {
    if (!engine || !loadedOf(state.phase)) return;
    dispatch({ type: "audioTimeChanged", audioSec: engine.getCurrentTime() });
  }

  function flush(reason: "flush" | "pagehide") {
    syncPosition();
    dispatch({ type: "flush", reason });
  }

  async function playWork(work: PlayableWork, start: WholeWorkStart): Promise<void> {
    if (work.status !== "ok") return;
    const token = playRequests.next();
    const prepared = await deps.prepareWork(work.id);
    if (!playRequests.isCurrent(token)) return;
    const plan = planWholeWork(prepared, start, {
      groupId: deps.newId(),
      via: start.kind === "resume" ? "resume" : "work",
      newId: deps.newId,
    });
    if (!plan) return;
    dispatch({ type: "replace", ...plan, works: [prepared] });
  }

  let enqueueChain: Promise<void> = Promise.resolve();
  let enqueueEpoch = 0;
  let activeDetails = 0;
  const waitingDetails: (() => void)[] = [];

  /** 同時に取る数を絞り、1件ごとに待つ時間へ上限を付ける */
  async function fetchDetail(workId: string): Promise<Work> {
    if (activeDetails >= DETAIL_CONCURRENCY) {
      await new Promise<void>((resolve) => waitingDetails.push(resolve));
    } else {
      activeDetails += 1;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        deps.loadWorkDetail(workId),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error("作品の詳細の取得がタイムアウトしました")),
            deps.detailTimeoutMs ?? DETAIL_TIMEOUT_MS,
          );
        }),
      ]);
    } finally {
      clearTimeout(timer);
      const next = waitingDetails.shift();
      if (next) next();
      else activeDetails -= 1;
    }
  }

  function enqueueInOrder(
    preparing: readonly Promise<Work>[],
    build: (prepared: readonly Work[]) => QueueEntry[],
    at: "next" | "end",
  ): Promise<void> {
    const settled = Promise.allSettled(preparing);
    const epoch = enqueueEpoch;
    const run = enqueueChain
      .then(() => settled)
      .then((results) => {
        if (destroyed || epoch !== enqueueEpoch) return;
        const prepared = results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
        dispatch({ type: "insert", entries: build(prepared), at });
        const failed = results.find((r) => r.status === "rejected");
        if (failed) throw failed.reason;
      });
    enqueueChain = run.catch(() => {});
    return run;
  }

  return {
    getState: () => state,
    subscribe(listener) {
      stateListeners.add(listener);
      return () => stateListeners.delete(listener);
    },
    subscribeEvents(listener) {
      eventListeners.add(listener);
      return () => eventListeners.delete(listener);
    },
    getSettings: settings.get,
    subscribeSettings: settings.subscribe,
    workChanged: (workId) => dispatch({ type: "workChanged", workId }),
    playWork,
    async playTrackRow(work, trackId) {
      const target = trackRowTarget(state.queue, work.id, trackId);
      if (target === null) return playWork(work, { kind: "track", trackId });
      playRequests.invalidate();
      dispatch({ type: "jump", entryId: target });
    },
    playFiles(files, startIndex) {
      const plan = planFiles(files, startIndex, deps.newId);
      if (!plan) return;
      playRequests.invalidate();
      dispatch({ type: "replace", ...plan });
    },
    enqueueWorks(works, at) {
      const playable = works.filter((work) => work.status === "ok");
      return enqueueInOrder(
        playable.map((work) => fetchDetail(work.id)),
        (prepared) =>
          prepared.flatMap((work) =>
            wholeWorkEntries(work, { groupId: deps.newId(), via: "enqueue", newId: deps.newId }),
          ),
        at,
      );
    },
    enqueueTrack: (track, at) =>
      enqueueInOrder(
        [],
        () => [
          {
            id: deps.newId(),
            kind: "track",
            workId: track.workId,
            trackId: track.trackId,
            whole: null,
            label: { title: track.title, workTitle: track.workTitle },
          },
        ],
        at,
      ),
    jumpTo(entryId) {
      playRequests.invalidate();
      dispatch({ type: "jump", entryId });
    },
    move: (entryIds, beforeId) => dispatch({ type: "move", entryIds, beforeId }),
    moveNext: (entryIds) => dispatch({ type: "moveNext", entryIds }),
    remove: (entryIds) => dispatch({ type: "remove", entryIds }),
    removeAfterCursor: () => dispatch({ type: "removeAfterCursor" }),
    removeUnplayable: () => dispatch({ type: "removeUnplayable" }),
    restorePrevious() {
      playRequests.invalidate();
      syncPosition();
      dispatch({ type: "restorePrevious" });
    },
    restore(queue, positionSec) {
      playRequests.invalidate();
      dispatch({ type: "restore", queue, positionSec });
    },
    play: () => dispatch({ type: "play" }),
    pause: () => dispatch({ type: "pause" }),
    togglePlay: () => dispatch({ type: "toggle" }),
    stop() {
      playRequests.invalidate();
      syncPosition();
      dispatch({ type: "stop" });
    },
    reset() {
      enqueueEpoch += 1;
      playRequests.invalidate();
      syncPosition();
      dispatch({ type: "stop" });
      dispatch({ type: "forgetPrevious" });
      for (const onReset of resetListeners) onReset();
    },
    next: () => dispatch({ type: "next" }),
    previous() {
      syncPosition();
      dispatch({ type: "previous" });
    },
    seek: (positionSec) => dispatch({ type: "seek", positionSec }),
    seekRelative(deltaSec) {
      syncPosition();
      dispatch({ type: "seek", positionSec: state.positionSec + deltaSec });
    },
    setVolume: (volume) => updateSettings({ volume }),
    setPlaybackRate: (playbackRate) => updateSettings({ playbackRate }),
    setChannelSwap: (channelSwap) => updateSettings({ channelSwap }),
    setRepeat: (repeat) => dispatch({ type: "setRepeat", repeat }),
    setAbPoint(point, positionSec) {
      if (positionSec === undefined) syncPosition();
      dispatch({ type: "setAbPoint", point, positionSec: positionSec ?? state.positionSec });
    },
    clearAb: () => dispatch({ type: "clearAb" }),
    retry: () => dispatch({ type: "retry" }),
    dismissError: () => dispatch({ type: "dismissError" }),
    flush,
    registerDrain(drain) {
      drains.add(drain);
      return () => drains.delete(drain);
    },
    registerReset(onReset) {
      resetListeners.add(onReset);
      return () => resetListeners.delete(onReset);
    },
    async flushRecords() {
      flush("flush");
      await Promise.all([...drains].map((drain) => drain()));
    },
    destroy() {
      destroyed = true;
      inbox.length = 0;
      playRequests.invalidate();
      if (tickTimer !== null) clearInterval(tickTimer);
      tickTimer = null;
      loadCleanup?.();
      loadCleanup = null;
      engine?.destroy();
      engine = null;
      stateListeners.clear();
      eventListeners.clear();
      drains.clear();
      resetListeners.clear();
    },
  };
}
