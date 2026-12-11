import {
  WORK_EXPANSION_MAX_WORKS,
  type Work,
  type WorkExpansion,
  type WorkExpansionRequest,
} from "@mimimilli/shared";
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
import { trackRowTarget, type EntryId, type Queue, type RepeatMode } from "./queue";
import {
  buildEntries,
  NothingEnqueuedError,
  planExpansion,
  type BuiltEntries,
  type EnqueueResult,
  type QueueRequest,
} from "./queueRequest";

const EXPANSION_TIMEOUT_MS = 15_000;

export interface PlaybackServiceDeps {
  createEngine: (callbacks: AudioEngineCallbacks, settings: PlaybackSettings) => AudioEngine;
  audioUrlOf: (track: LoadedTrack) => string;
  /** 再生準備の API を呼び、詳細キャッシュへ書く */
  prepareWork: (workId: string) => Promise<Work>;
  /** 作品の展開の API。1回に渡すのは WORK_EXPANSION_MAX_WORKS 件まで */
  expandWorks: (
    works: WorkExpansionRequest["works"],
    signal: AbortSignal,
  ) => Promise<WorkExpansion[]>;
  /** 展開を待つ上限。省くと 15 秒 */
  expansionTimeoutMs?: number;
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

/** 画面が受け取る口。状態は player の atom から読み、画面はここの操作と出来事だけを使う */
export interface PlaybackControls {
  subscribeEvents: (listener: PlaybackEventListener) => () => void;
  /**
   * キューへ入れる唯一の入口。作品は展開の API でまとめて展開し、頼んだ順に入れる（取得の速さに関わらない）。
   * 置き換えは、取得待ちの追加を捨ててから鳴らす。1作品の置き換えでトラックから始めるとき、今のまとまりに
   * そのトラックがあればそこへ移る。準備は状態機械が行う。入れられない作品は飛ばして数を返す。
   * 1つも入らなければ reject し、置き換えでも今のキューを保つ
   */
  enqueue: (request: QueueRequest) => Promise<EnqueueResult>;
  /** 取得待ちの置き換えは捨て、その取得も止める */
  jumpTo: (entryId: EntryId) => void;
  move: (entryIds: readonly EntryId[], beforeId: EntryId | null) => void;
  /** キューの中の項目を「次に再生」の位置へ動かす */
  moveNext: (entryIds: readonly EntryId[]) => void;
  remove: (entryIds: readonly EntryId[]) => void;
  removeAfterCursor: () => void;
  removeUnplayable: () => void;
  /** 置き換え・停止の直前のキューと入れ替え、一時停止で待つ。取得待ちの追加は捨てる */
  restorePrevious: () => void;
  play: () => void;
  pause: () => void;
  togglePlay: () => void;
  /** キューを空にする。取得待ちの追加は捨てる */
  stop: () => void;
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
}

/** root の再設定の配線（app 層）だけが使う操作 */
export interface PlaybackLifecycle {
  /** stop に加え、「前のキューに戻す」の控えも捨てる */
  reset: () => void;
  /** 今の位置を続きからとして書き、それまでの記録が届くのを待つ */
  flushRecords: () => Promise<void>;
}

/** 組み立て（app/model/appPlayback.ts）が持つ全体。状態の購読・復元・記録の聞き手の登録・破棄は画面へ渡さない */
export interface PlaybackService extends PlaybackControls, PlaybackLifecycle {
  getState: () => PlaybackState;
  subscribe: (listener: PlaybackStateListener) => () => void;
  getSettings: () => PlaybackSettings;
  /** 音量・速度・左右の入れ替えの変更を聞く。再生の状態とは別に流れる */
  subscribeSettings: (listener: PlaybackSettingsListener) => () => void;
  /** 作品のトラック・構成が変わった。その作品の準備の結果を捨てる */
  workChanged: (workId: string) => void;
  /** 起動時の復元用。保存したキューへ戻し、一時停止で待つ。記録は書かず、鳴っている再生の続きからも書かない */
  restore: (queue: Queue, positionSec: number) => void;
  /** engine の今の位置を取り込んでから、続きからを書く出来事を出す */
  flush: (reason: "flush" | "pagehide") => void;
  /** 聞き手が出来事から始めた書き込みを待てるようにする。戻り値で外す */
  registerDrain: (drain: () => Promise<void>) => () => void;
  /** reset のとき、聞き手が持つ未送信を捨てさせる。戻り値で外す */
  registerReset: (onReset: () => void) => () => void;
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

  /** 頼んだ順に入れるための列。キューを捨てる操作で空にする */
  let enqueueChain: Promise<void> = Promise.resolve();
  /** キューを捨てる操作のたびに進める。取得待ちの追加・置き換えはこれが変わったら捨てる */
  let queueEpoch = 0;
  /** 置き換えを頼むたび・移動したときに進める。取得待ちの置き換えはこれが変わったら捨てる */
  let replaceEpoch = 0;
  const pendingFetches = new Set<AbortController>();
  const replaceFetches = new Set<AbortController>();

  function abortAll(controllers: Set<AbortController>) {
    for (const controller of controllers) controller.abort();
    controllers.clear();
  }

  /** 取得待ちの置き換えを捨て、その取得も止める */
  function cancelPendingReplace() {
    replaceEpoch += 1;
    abortAll(replaceFetches);
  }

  /** 取得待ちの追加と置き換えを捨て、裏の取得も止める */
  function discardPending() {
    queueEpoch += 1;
    cancelPendingReplace();
    enqueueChain = Promise.resolve();
    abortAll(pendingFetches);
  }

  async function expandChunk(
    works: WorkExpansionRequest["works"],
    owners: readonly Set<AbortController>[],
  ): Promise<WorkExpansion[]> {
    const controller = new AbortController();
    for (const owner of owners) owner.add(controller);
    const timer = setTimeout(
      () => controller.abort(new Error("作品の展開がタイムアウトしました")),
      deps.expansionTimeoutMs ?? EXPANSION_TIMEOUT_MS,
    );
    try {
      return await Promise.race([
        deps.expandWorks(works, controller.signal),
        new Promise<never>((_, reject) => {
          controller.signal.addEventListener("abort", () => reject(controller.signal.reason), {
            once: true,
          });
        }),
      ]);
    } finally {
      clearTimeout(timer);
      for (const owner of owners) owner.delete(controller);
    }
  }

  /** 上限ごとに分けて同時に頼む。失敗した分の作品は null にし、全部失敗したら reject する */
  async function expand(
    request: QueueRequest,
    owners: readonly Set<AbortController>[],
  ): Promise<BuiltEntries> {
    const plan = planExpansion(request);
    const chunks: WorkExpansionRequest["works"][] = [];
    for (let at = 0; at < plan.targets.length; at += WORK_EXPANSION_MAX_WORKS) {
      chunks.push(plan.targets.slice(at, at + WORK_EXPANSION_MAX_WORKS));
    }
    const results = await Promise.allSettled(chunks.map((chunk) => expandChunk(chunk, owners)));
    const failure = results.find((result) => result.status === "rejected");
    if (failure && results.every((result) => result.status === "rejected")) throw failure.reason;
    const expansions = results.flatMap((result, index) =>
      result.status === "fulfilled" ? result.value : chunks[index]!.map(() => null),
    );
    return buildEntries(request, plan, expansions, deps.newId);
  }

  function apply(request: QueueRequest, built: BuiltEntries): EnqueueResult {
    const { place } = request;
    if (built.entries.length === 0) {
      if (built.skipped > 0) throw new NothingEnqueuedError(built.skipped);
      return { skipped: 0 };
    }
    if (place.kind === "insert") {
      dispatch({ type: "insert", entries: built.entries, at: place.at });
    } else if (built.cursorId !== null) {
      dispatch({
        type: "replace",
        entries: built.entries,
        cursorId: built.cursorId,
        positionSec: built.positionSec,
      });
    }
    return { skipped: built.skipped };
  }

  /** 1作品をトラックから始める置き換えで、今のまとまりにそのトラックがあればその項目 */
  function rowInCurrentGroup(request: QueueRequest): EntryId | null {
    const { items, place } = request;
    const [item] = items;
    if (place.kind !== "replace" || place.start.kind !== "work") return null;
    const { from } = place.start;
    if (from.kind !== "track" || items.length !== 1 || item?.kind !== "work") return null;
    return trackRowTarget(state.queue, item.workId, from.trackId);
  }

  function enqueue(request: QueueRequest): Promise<EnqueueResult> {
    const discarded: EnqueueResult = { skipped: 0 };
    if (destroyed) return Promise.resolve(discarded);
    const replacing = request.place.kind === "replace";
    const row = rowInCurrentGroup(request);
    if (row !== null) {
      cancelPendingReplace();
      dispatch({ type: "jump", entryId: row });
      return Promise.resolve(discarded);
    }
    if (replacing) discardPending();
    const epochs = { queue: queueEpoch, replace: replaceEpoch };
    const isCurrent = () =>
      !destroyed && epochs.queue === queueEpoch && (!replacing || epochs.replace === replaceEpoch);
    const owners = replacing ? [pendingFetches, replaceFetches] : [pendingFetches];
    const settled = expand(request, owners).then(
      (built) => ({ ok: true as const, built }),
      (error: unknown) => ({ ok: false as const, error }),
    );
    const run = enqueueChain
      .then(() => settled)
      .then((result) => {
        if (!isCurrent()) return discarded;
        if (!result.ok) throw result.error;
        return apply(request, result.built);
      });
    enqueueChain = run.then(
      () => {},
      () => {},
    );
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
    enqueue,
    jumpTo(entryId) {
      cancelPendingReplace();
      dispatch({ type: "jump", entryId });
    },
    move: (entryIds, beforeId) => dispatch({ type: "move", entryIds, beforeId }),
    moveNext: (entryIds) => dispatch({ type: "moveNext", entryIds }),
    remove: (entryIds) => dispatch({ type: "remove", entryIds }),
    removeAfterCursor: () => dispatch({ type: "removeAfterCursor" }),
    removeUnplayable: () => dispatch({ type: "removeUnplayable" }),
    restorePrevious() {
      discardPending();
      syncPosition();
      dispatch({ type: "restorePrevious" });
    },
    restore(queue, positionSec) {
      discardPending();
      dispatch({ type: "restore", queue, positionSec });
    },
    play: () => dispatch({ type: "play" }),
    pause: () => dispatch({ type: "pause" }),
    togglePlay: () => dispatch({ type: "toggle" }),
    stop() {
      discardPending();
      syncPosition();
      dispatch({ type: "stop" });
    },
    reset() {
      discardPending();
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
      discardPending();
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
