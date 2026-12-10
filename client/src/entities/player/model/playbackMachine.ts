import type { AudioEngineError } from "../../../shared/model/audioEngineError";
import {
  hasReachedMediaEnd,
  mediaDurationSec,
  mediaStart,
  preparationOf,
  resolveEntry,
  reusesAsset,
  sharesAsset,
  toAudioSec,
  toRelativeSec,
  type LoadedTrack,
  type Preparations,
  type PreparedWork,
} from "./entryResolution";
import { isAbRepeatEstablished, type AbRepeatRange } from "./playerCoreState";
import {
  appendEntries,
  emptyQueue,
  entriesAfter,
  entriesBefore,
  entryIdsAfterCursor,
  findEntry,
  insertNext,
  moveEntries,
  moveToNext,
  removeEntries,
  type EntryId,
  type Queue,
  type QueueEntry,
  type RepeatMode,
} from "./queue";

export type PlaybackStatus = "idle" | "loading" | "playing" | "paused" | "ended" | "error";

export type PlaybackError =
  | { kind: "engine"; error: AudioEngineError }
  | { kind: "preparation"; message: string };

/** engine に読み込んだトラックと、それに付いて回る状態 */
export interface LoadedSlot {
  kind: "loaded";
  track: LoadedTrack;
  /** メタデータが読め、初回シークが済んで engine の位置が信用できるか */
  engineReady: boolean;
  /** トラックの終端に達して止まっているか */
  trackEnded: boolean;
  /** engine が知らせたファイル全体の長さ */
  fileDurationSec: number | null;
  abRepeat: AbRepeatRange;
}

/** 作品の準備を待って読み込む項目。engine には何も載っていない */
export interface WaitingSlot {
  kind: "waiting";
  entryId: EntryId;
  autoplay: boolean;
  /** 準備の結果、再生できなかったときに次を探す向き */
  direction: "forward" | "backward";
  /** 後ろ向きに移って鳴らせる項目が無かったときに戻る先 */
  returnTo: { entryId: EntryId; positionSec: number } | null;
}

export type EngineSlot = { kind: "empty" } | WaitingSlot | LoadedSlot;

export interface SavedQueue {
  queue: Queue;
  positionSec: number;
}

export interface PlaybackSettings {
  volume: number;
  playbackRate: number;
  channelSwap: boolean;
}

export interface PlaybackState {
  queue: Queue;
  status: PlaybackStatus;
  /** トラック相対の秒。読み込む前は、読み込んだときに始める位置 */
  positionSec: number;
  slot: EngineSlot;
  preparations: Preparations;
  error: PlaybackError | null;
  consecutiveFailures: number;
  settings: PlaybackSettings;
  /** 「次に再生」で直前に入れた最後の項目。現在の項目が変わるか、並べ替えるか、キューを置き換えたら忘れる */
  nextInsertAnchor: EntryId | null;
  /** 置き換え・停止の直前のキュー。「前のキューに戻す」で戻す */
  previousQueue: SavedQueue | null;
  nextRequestId: number;
}

export const DEFAULT_PLAYBACK_SETTINGS: PlaybackSettings = {
  volume: 75,
  playbackRate: 1,
  channelSwap: false,
};

const EMPTY_SLOT: EngineSlot = { kind: "empty" };
const NO_AB: AbRepeatRange = { a: null, b: null };

export function initialPlaybackState(
  settings: PlaybackSettings = DEFAULT_PLAYBACK_SETTINGS,
): PlaybackState {
  return {
    queue: emptyQueue(),
    status: "idle",
    positionSec: 0,
    slot: EMPTY_SLOT,
    preparations: {},
    error: null,
    consecutiveFailures: 0,
    settings,
    nextInsertAnchor: null,
    previousQueue: null,
    nextRequestId: 1,
  };
}

/** 連続して読み込めなかったら止める件数。全部読めないときに飛ばし続けないため */
export const MAX_CONSECUTIVE_FAILURES = 2;
/** 「前へ」でトラックの頭へ戻すか前の項目へ移るかの境目 */
export const PREVIOUS_RESTART_THRESHOLD_SEC = 3;

export type CheckpointReason =
  | "interval"
  | "pause"
  | "stop"
  | "leave"
  | "error"
  | "flush"
  | "pagehide";

export type PlaybackInput =
  | {
      type: "replace";
      entries: readonly QueueEntry[];
      cursorId: EntryId;
      positionSec?: number;
      /** 置き換える前に準備を済ませた作品 */
      works?: readonly PreparedWork[];
    }
  | { type: "restore"; queue: Queue; positionSec: number }
  | { type: "restorePrevious" }
  | { type: "insert"; entries: readonly QueueEntry[]; at: "next" | "end" }
  | { type: "move"; entryIds: readonly EntryId[]; beforeId: EntryId | null }
  /** キューの中の項目を「次に再生」の位置へ動かす */
  | { type: "moveNext"; entryIds: readonly EntryId[] }
  | { type: "remove"; entryIds: readonly EntryId[] }
  | { type: "removeAfterCursor" }
  | { type: "removeUnplayable" }
  | { type: "stop" }
  | { type: "forgetPrevious" }
  | { type: "jump"; entryId: EntryId }
  | { type: "next" }
  | { type: "previous" }
  | { type: "setRepeat"; repeat: RepeatMode }
  | { type: "play" }
  | { type: "pause" }
  | { type: "toggle" }
  | { type: "seek"; positionSec: number }
  | { type: "setVolume"; volume: number }
  | { type: "setPlaybackRate"; playbackRate: number }
  | { type: "setChannelSwap"; enabled: boolean }
  | { type: "setAbPoint"; point: "a" | "b"; positionSec: number }
  | { type: "clearAb" }
  | { type: "retry" }
  | { type: "dismissError" }
  | { type: "tick" }
  | { type: "flush"; reason: "flush" | "pagehide" }
  | { type: "audioPlaying" }
  | { type: "audioPaused" }
  | { type: "audioReady" }
  | { type: "audioTimeChanged"; audioSec: number }
  | { type: "audioDurationChanged"; durationSec: number }
  | { type: "audioEnded" }
  | { type: "audioFailed"; error: AudioEngineError }
  | { type: "workPrepared"; requestId: number; work: PreparedWork }
  /** 作品のトラック・構成が変わった。準備の結果を捨て、次に要るときに準備し直す */
  | { type: "workChanged"; workId: string }
  | {
      type: "workPrepareFailed";
      requestId: number;
      workId: string;
      reason: "unavailable" | "network";
      message: string;
    };

/** audioSec はファイル内の絶対秒 */
export type EngineCommand =
  | {
      type: "load";
      track: LoadedTrack;
      audioSec: number;
      autoplay: boolean;
      /** 読み込み済みの音源を使い、シークだけで移る */
      reusesAsset: boolean;
      playbackRate: number;
    }
  | { type: "play" }
  | { type: "pause" }
  | { type: "seek"; audioSec: number }
  | { type: "setVolume"; volume: number }
  | { type: "setPlaybackRate"; playbackRate: number }
  | { type: "setChannelSwap"; enabled: boolean };

export type PlaybackCommand =
  | EngineCommand
  | { type: "prepareWork"; workId: string; requestId: number };

export type PlaybackEvent =
  | { type: "entered"; track: LoadedTrack }
  | { type: "checkpoint"; reason: CheckpointReason; track: LoadedTrack; positionSec: number }
  /** 自然に聴き終えた。次へ・エラーで離れたとき、1トラックのリピートで頭へ戻ったときは出ない */
  | { type: "finished"; track: LoadedTrack }
  /** 読み込めずに次へ飛ばした。skipped が false なら止まった */
  | { type: "trackFailed"; track: LoadedTrack; skipped: boolean }
  /** 再生できない項目を飛ばした */
  | { type: "unplayableSkipped"; entries: QueueEntry[] }
  /** listChanged は列かリピートが変わったとき。false なら現在位置だけ */
  | { type: "queueChanged"; listChanged: boolean };

export interface PlaybackTransition {
  state: PlaybackState;
  commands: PlaybackCommand[];
  events: PlaybackEvent[];
}

interface Out {
  commands: PlaybackCommand[];
  events: PlaybackEvent[];
}

export function isActiveStatus(status: PlaybackStatus): boolean {
  return status === "playing" || status === "loading";
}

export function loadedSlotOf(state: PlaybackState): LoadedSlot | null {
  return state.slot.kind === "loaded" ? state.slot : null;
}

/** 今のトラックの長さ。読み込む前は準備済みの作品の記載から引く。未知は null */
export function durationOf(state: PlaybackState): number | null {
  const loaded = loadedSlotOf(state);
  if (loaded) return mediaDurationSec(loaded.track.media, loaded.fileDurationSec);
  const entry = findEntry(state.queue, state.queue.cursorId);
  if (!entry) return null;
  const resolution = resolveEntry(entry, state.preparations);
  return resolution.kind === "ready" ? mediaDurationSec(resolution.track.media, null) : null;
}

function checkpoint(state: PlaybackState, out: Out, reason: CheckpointReason): void {
  const loaded = loadedSlotOf(state);
  if (!loaded || !loaded.engineReady || loaded.trackEnded) return;
  out.events.push({
    type: "checkpoint",
    reason,
    track: loaded.track,
    positionSec: state.positionSec,
  });
}

function withLoaded(
  state: PlaybackState,
  loaded: LoadedSlot,
  patch: Partial<Omit<LoadedSlot, "kind" | "track">>,
): PlaybackState {
  return { ...state, slot: { ...loaded, ...patch } };
}

/** engine から外し、何も載っていない状態にする。鳴っていれば止める */
function unload(state: PlaybackState, out: Out): PlaybackState {
  if (state.slot.kind === "loaded" && isActiveStatus(state.status)) {
    out.commands.push({ type: "pause" });
  }
  return { ...state, slot: EMPTY_SLOT };
}

function requestPreparation(state: PlaybackState, out: Out, workId: string): PlaybackState {
  const requestId = state.nextRequestId;
  out.commands.push({ type: "prepareWork", workId, requestId });
  return {
    ...state,
    nextRequestId: requestId + 1,
    preparations: { ...state.preparations, [workId]: { status: "pending", requestId } },
  };
}

function loadTrack(
  state: PlaybackState,
  out: Out,
  track: LoadedTrack,
  positionSec: number,
  autoplay: boolean,
  announce = true,
): PlaybackState {
  const previous = loadedSlotOf(state);
  const reuses = previous !== null && previous.engineReady && reusesAsset(previous.track, track);
  out.commands.push({
    type: "load",
    track,
    audioSec: toAudioSec(positionSec, track.media),
    autoplay,
    reusesAsset: reuses,
    playbackRate: state.settings.playbackRate,
  });
  if (announce) out.events.push({ type: "entered", track });
  const status: PlaybackStatus = !autoplay
    ? "paused"
    : reuses && state.status === "playing"
      ? "playing"
      : "loading";
  return {
    ...state,
    queue: { ...state.queue, cursorId: track.entry.id },
    status,
    positionSec,
    slot: {
      kind: "loaded",
      track,
      engineReady: reuses,
      trackEnded: false,
      fileDurationSec: reuses ? previous.fileDurationSec : null,
      abRepeat: NO_AB,
    },
    error: null,
  };
}

interface MoveOptions {
  /** 候補の先頭（狙った項目）を鳴らすときの位置。飛ばした先は0秒から */
  positionSec: number;
  autoplay: boolean;
  direction: "forward" | "backward";
  returnTo?: WaitingSlot["returnTo"];
}

/**
 * 候補を順に見て、最初に鳴らせる項目へ移る。再生できないと分かっている項目は飛ばし、
 * 準備が要る項目では準備を待つ。移れる項目が無ければ null。
 */
function moveTo(
  state: PlaybackState,
  out: Out,
  candidates: readonly QueueEntry[],
  options: MoveOptions,
): PlaybackState | null {
  const resolutions = candidates.map((entry) => resolveEntry(entry, state.preparations));
  const index = resolutions.findIndex((resolution) => resolution.kind !== "unplayable");
  const skipped = index < 0 ? [...candidates] : candidates.slice(0, index);
  if (skipped.length > 0) out.events.push({ type: "unplayableSkipped", entries: skipped });
  const entry = candidates[index];
  const resolution = resolutions[index];
  if (!entry || !resolution) return null;
  const positionSec = index === 0 ? options.positionSec : 0;
  if (resolution.kind === "ready") {
    return loadTrack(state, out, resolution.track, positionSec, options.autoplay);
  }
  const waiting: PlaybackState = {
    ...unload(state, out),
    queue: { ...state.queue, cursorId: entry.id },
    status: options.autoplay ? "loading" : "paused",
    positionSec,
    slot: {
      kind: "waiting",
      entryId: entry.id,
      autoplay: options.autoplay,
      direction: options.direction,
      returnTo: options.returnTo ?? null,
    },
    error: null,
  };
  return resolution.kind === "unprepared" && entry.kind === "track"
    ? requestPreparation(waiting, out, entry.workId)
    : waiting;
}

function candidatesFrom(queue: Queue, entryId: EntryId, direction: "forward" | "backward") {
  const self = findEntry(queue, entryId);
  if (!self) return [];
  return direction === "forward"
    ? [self, ...entriesAfter(queue, entryId, queue.repeat === "queue")]
    : [self, ...entriesBefore(queue, entryId)];
}

function upcoming(queue: Queue): QueueEntry[] {
  return queue.cursorId === null
    ? []
    : entriesAfter(queue, queue.cursorId, queue.repeat === "queue");
}

/** 「次へ」で移る項目。鳴らせない項目は飛ばす */
export function nextEntry(state: PlaybackState): QueueEntry | null {
  return (
    upcoming(state.queue).find(
      (entry) => resolveEntry(entry, state.preparations).kind !== "unplayable",
    ) ?? null
  );
}

/** 「次へ」で移れる項目があるか */
export function hasNextEntry(state: PlaybackState): boolean {
  return nextEntry(state) !== null;
}

/** 鳴らせる項目が無く、今の位置で終わる */
function endAt(state: PlaybackState, out: Out): PlaybackState {
  return { ...unload(state, out), status: "ended" };
}

function startFromCursor(state: PlaybackState, out: Out, autoplay: boolean): PlaybackState {
  if (state.queue.cursorId === null) return state;
  return (
    moveTo(state, out, candidatesFrom(state.queue, state.queue.cursorId, "forward"), {
      positionSec: state.positionSec,
      autoplay,
      direction: "forward",
    }) ?? endAt(state, out)
  );
}

/** 何も読み込まず、現在位置で一時停止して待つ */
function parkAt(state: PlaybackState, out: Out, queue: Queue, positionSec: number): PlaybackState {
  return {
    ...unload(state, out),
    queue,
    status: queue.entries.length === 0 ? "idle" : "paused",
    positionSec,
    error: null,
    consecutiveFailures: 0,
  };
}

/** 一時停止で待ち、現在の項目が作品のトラックなら、バーに長さと秒が出るよう作品を準備しておく */
function parkAndPrepare(
  state: PlaybackState,
  out: Out,
  queue: Queue,
  positionSec: number,
): PlaybackState {
  const parked = parkAt(state, out, queue, positionSec);
  const entry = findEntry(parked.queue, parked.queue.cursorId);
  if (entry?.kind !== "track" || parked.preparations[entry.workId]) return parked;
  return requestPreparation(parked, out, entry.workId);
}

/** 外から渡された列の現在位置を、列の中の項目（空なら null）に正す */
function normalizedQueue(queue: Queue): Queue {
  if (queue.entries.length === 0) return emptyQueue(queue.repeat);
  if (findEntry(queue, queue.cursorId)) return queue;
  return { ...queue, cursorId: queue.entries[0]!.id };
}

function saved(state: PlaybackState): SavedQueue | null {
  return state.queue.entries.length === 0
    ? null
    : { queue: state.queue, positionSec: state.positionSec };
}

function finishTrack(state: PlaybackState, out: Out, virtualEnd: boolean): PlaybackState {
  const loaded = loadedSlotOf(state);
  if (!loaded || loaded.trackEnded) return state;
  if (state.queue.repeat === "track") {
    out.commands.push({ type: "seek", audioSec: mediaStart(loaded.track.media) }, { type: "play" });
    return { ...state, status: "playing", positionSec: 0 };
  }
  out.events.push({ type: "finished", track: loaded.track });
  const candidates = upcoming(state.queue);
  const firstPlayable = candidates
    .map((entry) => resolveEntry(entry, state.preparations))
    .find((resolution) => resolution.kind !== "unplayable");
  const continuesAsset =
    firstPlayable?.kind === "ready" && sharesAsset(loaded.track, firstPlayable.track);
  // 準備を待つときは unload が止める
  const waits = firstPlayable !== undefined && firstPlayable.kind !== "ready";
  if (virtualEnd && !continuesAsset && !waits) out.commands.push({ type: "pause" });
  const ended = withLoaded(state, loaded, { trackEnded: true });
  const moved = moveTo(ended, out, candidates, {
    positionSec: 0,
    autoplay: true,
    direction: "forward",
  });
  return moved ?? { ...ended, status: "ended" };
}

function reduceAudioTime(state: PlaybackState, out: Out, audioSec: number): PlaybackState {
  const loaded = loadedSlotOf(state);
  if (!loaded || !loaded.engineReady) return state;
  const { media } = loaded.track;
  const positionSec = toRelativeSec(audioSec, media, durationOf(state));
  const { abRepeat } = loaded;
  if (isAbRepeatEstablished(abRepeat) && positionSec >= abRepeat.b) {
    out.commands.push({ type: "seek", audioSec: toAudioSec(abRepeat.a, media) });
    return { ...state, positionSec: abRepeat.a };
  }
  if (hasReachedMediaEnd(audioSec, media)) return finishTrack({ ...state, positionSec }, out, true);
  const playing = loaded.trackEnded ? withLoaded(state, loaded, { trackEnded: false }) : state;
  return { ...playing, positionSec };
}

function onPreparationSettled(state: PlaybackState, out: Out, workId: string): PlaybackState {
  const slot = state.slot;
  if (slot.kind !== "waiting") return state;
  const entry = findEntry(state.queue, slot.entryId);
  if (entry?.kind !== "track" || entry.workId !== workId) return state;
  const settled: PlaybackState = { ...state, slot: EMPTY_SLOT };
  const moved = moveTo(settled, out, candidatesFrom(state.queue, slot.entryId, slot.direction), {
    positionSec: state.positionSec,
    autoplay: slot.autoplay,
    direction: slot.direction,
    returnTo: slot.returnTo,
  });
  return moved ?? returnFromWaiting(settled, slot) ?? endAt(settled, out);
}

/** 後ろ向きに移って待っていた項目を諦め、元の項目と秒へ戻って一時停止で待つ。戻り先が無ければ null */
function returnFromWaiting(state: PlaybackState, slot: WaitingSlot): PlaybackState | null {
  const returnTo = slot.returnTo;
  if (!returnTo || !findEntry(state.queue, returnTo.entryId)) return null;
  return {
    ...state,
    queue: { ...state.queue, cursorId: returnTo.entryId },
    slot: EMPTY_SLOT,
    status: "paused",
    positionSec: returnTo.positionSec,
  };
}

function reduceFailure(state: PlaybackState, out: Out, error: AudioEngineError): PlaybackState {
  const loaded = loadedSlotOf(state);
  if (!loaded || state.status === "idle" || state.status === "ended") return state;
  checkpoint(state, out, "error");
  const consecutiveFailures = state.consecutiveFailures + 1;
  const failed = withLoaded(state, loaded, { engineReady: false });
  const stop = (): PlaybackState => {
    out.events.push({ type: "trackFailed", track: loaded.track, skipped: false });
    return {
      ...failed,
      status: "error",
      error: { kind: "engine", error },
      consecutiveFailures,
    };
  };
  if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) return stop();
  const skippedOut: Out = { commands: [], events: [] };
  const moved = moveTo(failed, skippedOut, upcoming(state.queue), {
    positionSec: 0,
    autoplay: isActiveStatus(state.status),
    direction: "forward",
  });
  if (!moved) return stop();
  out.events.push({ type: "trackFailed", track: loaded.track, skipped: true });
  out.commands.push(...skippedOut.commands);
  out.events.push(...skippedOut.events);
  return { ...moved, consecutiveFailures };
}

function removeAndFollow(
  state: PlaybackState,
  out: Out,
  entryIds: readonly EntryId[],
): PlaybackState {
  const result = removeEntries(state.queue, entryIds, state.queue.repeat === "queue");
  if (result.cursor === "kept") {
    if (result.queue === state.queue) return state;
    return { ...state, queue: result.queue };
  }
  checkpoint(state, out, "leave");
  if (result.cursor === "emptied") return parkAt(state, out, result.queue, 0);
  const pruned = { ...state, queue: result.queue, consecutiveFailures: 0 };
  if (result.cursor === "fellBack") return parkAt(pruned, out, result.queue, 0);
  const cursorId = result.queue.cursorId!;
  return (
    moveTo(pruned, out, candidatesFrom(result.queue, cursorId, "forward"), {
      positionSec: 0,
      autoplay: isActiveStatus(state.status),
      direction: "forward",
    }) ?? parkAt(pruned, out, result.queue, 0)
  );
}

function retry(state: PlaybackState, out: Out): PlaybackState {
  const retrying: PlaybackState = { ...state, error: null, consecutiveFailures: 0 };
  const slot = state.slot;
  if (slot.kind === "waiting") {
    const entry = findEntry(state.queue, slot.entryId);
    if (entry?.kind !== "track") return state;
    return requestPreparation(
      { ...retrying, status: "loading", slot: { ...slot, autoplay: true } },
      out,
      entry.workId,
    );
  }
  if (slot.kind === "loaded") {
    return loadTrack(
      withLoaded(retrying, slot, { engineReady: false }),
      out,
      slot.track,
      state.positionSec,
      true,
      false,
    );
  }
  return startFromCursor(retrying, out, true);
}

function play(state: PlaybackState, out: Out): PlaybackState {
  if (state.status === "error") return retry(state, out);
  const slot = state.slot;
  if (slot.kind === "waiting") {
    const resumed: PlaybackState = {
      ...state,
      status: "loading",
      slot: { ...slot, autoplay: true },
    };
    const entry = findEntry(state.queue, slot.entryId);
    if (entry?.kind !== "track" || state.preparations[entry.workId]?.status === "pending") {
      return resumed;
    }
    return requestPreparation(resumed, out, entry.workId);
  }
  if (slot.kind === "loaded") {
    if (state.status === "ended") {
      const moved = moveTo(state, out, upcoming(state.queue), {
        positionSec: 0,
        autoplay: true,
        direction: "forward",
      });
      if (moved) return moved;
    }
    out.commands.push({ type: "play" });
    return state;
  }
  return startFromCursor({ ...state, consecutiveFailures: 0 }, out, true);
}

function pause(state: PlaybackState, out: Out): PlaybackState {
  if (state.status === "error") return state;
  const slot = state.slot;
  if (slot.kind === "waiting") {
    return { ...state, status: "paused", slot: { ...slot, autoplay: false } };
  }
  if (slot.kind === "loaded") out.commands.push({ type: "pause" });
  return state;
}

function step(
  state: PlaybackState,
  out: Out,
  candidates: readonly QueueEntry[],
  options: MoveOptions,
): PlaybackState | null {
  if (!moveTo(state, { commands: [], events: [] }, candidates, options)) return null;
  checkpoint(state, out, "leave");
  return moveTo({ ...state, consecutiveFailures: 0 }, out, candidates, options);
}

function reduce(state: PlaybackState, input: PlaybackInput, out: Out): PlaybackState {
  switch (input.type) {
    case "replace": {
      if (!input.entries.some((entry) => entry.id === input.cursorId)) return state;
      checkpoint(state, out, "leave");
      const replaced: PlaybackState = {
        ...state,
        queue: { entries: input.entries, cursorId: input.cursorId, repeat: state.queue.repeat },
        preparations: Object.fromEntries(
          (input.works ?? []).map((work) => [work.id, preparationOf(work)]),
        ),
        previousQueue: saved(state) ?? state.previousQueue,
        nextInsertAnchor: null,
        error: null,
        consecutiveFailures: 0,
        positionSec: input.positionSec ?? 0,
      };
      return startFromCursor(replaced, out, true);
    }
    case "restore": {
      const queue = normalizedQueue(input.queue);
      return parkAndPrepare(
        { ...state, preparations: {} },
        out,
        queue,
        queue.cursorId === input.queue.cursorId ? input.positionSec : 0,
      );
    }
    case "restorePrevious": {
      const previous = state.previousQueue;
      if (!previous) return state;
      checkpoint(state, out, "leave");
      return parkAndPrepare(
        { ...state, previousQueue: saved(state), preparations: {}, nextInsertAnchor: null },
        out,
        previous.queue,
        previous.positionSec,
      );
    }
    case "insert": {
      if (input.entries.length === 0) return state;
      const wasEmpty = state.queue.entries.length === 0;
      const inserted =
        input.at === "next"
          ? insertNext(state.queue, input.entries, state.nextInsertAnchor)
          : { queue: appendEntries(state.queue, input.entries), anchor: state.nextInsertAnchor };
      const next = { ...state, queue: inserted.queue, nextInsertAnchor: inserted.anchor };
      return wasEmpty ? parkAndPrepare(next, out, inserted.queue, 0) : next;
    }
    case "move": {
      const queue = moveEntries(state.queue, input.entryIds, input.beforeId);
      return queue === state.queue ? state : { ...state, queue, nextInsertAnchor: null };
    }
    case "moveNext": {
      const moved = moveToNext(state.queue, input.entryIds, state.nextInsertAnchor);
      if (moved.queue === state.queue && moved.anchor === state.nextInsertAnchor) return state;
      return { ...state, queue: moved.queue, nextInsertAnchor: moved.anchor };
    }
    case "remove":
      return removeAndFollow(state, out, input.entryIds);
    case "removeAfterCursor":
      return removeAndFollow(state, out, entryIdsAfterCursor(state.queue));
    case "removeUnplayable":
      return removeAndFollow(
        state,
        out,
        state.queue.entries
          .filter((entry) => resolveEntry(entry, state.preparations).kind === "unplayable")
          .map((entry) => entry.id),
      );
    case "stop": {
      if (state.queue.entries.length === 0) return state;
      checkpoint(state, out, "stop");
      return parkAt(
        { ...state, previousQueue: saved(state), preparations: {} },
        out,
        emptyQueue(state.queue.repeat),
        0,
      );
    }
    case "forgetPrevious":
      return state.previousQueue ? { ...state, previousQueue: null } : state;
    case "jump": {
      if (!findEntry(state.queue, input.entryId)) return state;
      if (input.entryId === state.queue.cursorId) {
        return isActiveStatus(state.status) ? state : play(state, out);
      }
      checkpoint(state, out, "leave");
      return (
        moveTo(
          { ...state, consecutiveFailures: 0 },
          out,
          candidatesFrom(state.queue, input.entryId, "forward"),
          { positionSec: 0, autoplay: true, direction: "forward" },
        ) ?? state
      );
    }
    case "next":
      return (
        step(state, out, upcoming(state.queue), {
          positionSec: 0,
          autoplay: isActiveStatus(state.status),
          direction: "forward",
        }) ?? state
      );
    case "previous": {
      const restart = (): PlaybackState => {
        const loaded = loadedSlotOf(state);
        if (!loaded) return { ...state, positionSec: 0 };
        out.commands.push({ type: "seek", audioSec: mediaStart(loaded.track.media) });
        return { ...withLoaded(state, loaded, { trackEnded: false }), positionSec: 0 };
      };
      const cursorId = state.queue.cursorId;
      if (state.positionSec > PREVIOUS_RESTART_THRESHOLD_SEC || cursorId === null) {
        return restart();
      }
      return (
        step(state, out, entriesBefore(state.queue, cursorId), {
          positionSec: 0,
          autoplay: isActiveStatus(state.status),
          direction: "backward",
          returnTo: { entryId: cursorId, positionSec: state.positionSec },
        }) ?? restart()
      );
    }
    case "setRepeat":
      return input.repeat === state.queue.repeat
        ? state
        : { ...state, queue: { ...state.queue, repeat: input.repeat } };
    case "play":
      return play(state, out);
    case "pause":
      return pause(state, out);
    case "toggle":
      return isActiveStatus(state.status) ? pause(state, out) : play(state, out);
    case "seek": {
      if (state.queue.cursorId === null) return state;
      const positionSec = Math.max(
        0,
        Math.min(input.positionSec, durationOf(state) ?? Number.POSITIVE_INFINITY),
      );
      const loaded = loadedSlotOf(state);
      if (!loaded) return { ...state, positionSec };
      out.commands.push({ type: "seek", audioSec: toAudioSec(positionSec, loaded.track.media) });
      return { ...withLoaded(state, loaded, { trackEnded: false }), positionSec };
    }
    case "setVolume": {
      const volume = Math.max(0, Math.min(100, input.volume));
      out.commands.push({ type: "setVolume", volume });
      return { ...state, settings: { ...state.settings, volume } };
    }
    case "setPlaybackRate":
      out.commands.push({ type: "setPlaybackRate", playbackRate: input.playbackRate });
      return { ...state, settings: { ...state.settings, playbackRate: input.playbackRate } };
    case "setChannelSwap":
      out.commands.push({ type: "setChannelSwap", enabled: input.enabled });
      return { ...state, settings: { ...state.settings, channelSwap: input.enabled } };
    case "setAbPoint": {
      const loaded = loadedSlotOf(state);
      if (!loaded) return state;
      const points = { ...loaded.abRepeat, [input.point]: input.positionSec };
      const abRepeat =
        points.a !== null && points.b !== null && points.a > points.b
          ? { a: points.b, b: points.a }
          : points;
      return withLoaded(state, loaded, { abRepeat });
    }
    case "clearAb": {
      const loaded = loadedSlotOf(state);
      return loaded ? withLoaded(state, loaded, { abRepeat: NO_AB }) : state;
    }
    case "retry":
      return state.status === "error" ? retry(state, out) : state;
    case "dismissError": {
      if (state.status !== "error") return state;
      const dismissed: PlaybackState = {
        ...state,
        status: "paused",
        error: null,
        consecutiveFailures: 0,
      };
      if (state.slot.kind !== "waiting") return dismissed;
      return returnFromWaiting(dismissed, state.slot) ?? { ...dismissed, slot: EMPTY_SLOT };
    }
    case "tick":
      if (state.status === "playing") checkpoint(state, out, "interval");
      return state;
    case "flush":
      checkpoint(state, out, input.reason);
      return state;
    case "audioPlaying": {
      const loaded = loadedSlotOf(state);
      if (!loaded) return state;
      const playing: PlaybackState = {
        ...state,
        status: "playing",
        error: null,
        consecutiveFailures: 0,
      };
      if (!loaded.trackEnded) return playing;
      out.commands.push({ type: "seek", audioSec: mediaStart(loaded.track.media) });
      return { ...withLoaded(playing, loaded, { trackEnded: false }), positionSec: 0 };
    }
    case "audioPaused": {
      const loaded = loadedSlotOf(state);
      if (!loaded || loaded.trackEnded || state.status === "ended" || state.status === "error") {
        return state;
      }
      checkpoint(state, out, "pause");
      return { ...state, status: "paused" };
    }
    case "audioReady": {
      const loaded = loadedSlotOf(state);
      return loaded && !loaded.engineReady
        ? withLoaded(state, loaded, { engineReady: true })
        : state;
    }
    case "audioTimeChanged":
      return reduceAudioTime(state, out, input.audioSec);
    case "audioDurationChanged": {
      const loaded = loadedSlotOf(state);
      return loaded ? withLoaded(state, loaded, { fileDurationSec: input.durationSec }) : state;
    }
    case "audioEnded":
      return finishTrack(state, out, false);
    case "audioFailed":
      return reduceFailure(state, out, input.error);
    case "workPrepared": {
      const current = state.preparations[input.work.id];
      if (current?.status !== "pending" || current.requestId !== input.requestId) return state;
      const settled = {
        ...state,
        preparations: { ...state.preparations, [input.work.id]: preparationOf(input.work) },
      };
      return onPreparationSettled(settled, out, input.work.id);
    }
    case "workChanged": {
      const current = state.preparations[input.workId];
      if (!current || current.status === "pending") return state;
      const preparations = Object.fromEntries(
        Object.entries(state.preparations).filter(([workId]) => workId !== input.workId),
      );
      return { ...state, preparations };
    }
    case "workPrepareFailed": {
      const current = state.preparations[input.workId];
      if (current?.status !== "pending" || current.requestId !== input.requestId) return state;
      const settled = {
        ...state,
        preparations: {
          ...state.preparations,
          [input.workId]:
            input.reason === "unavailable"
              ? { status: "unavailable", cause: "notFound" }
              : { status: "failed" },
        } satisfies Preparations,
      };
      if (input.reason === "unavailable") return onPreparationSettled(settled, out, input.workId);
      const slot = state.slot;
      const waitingEntry = slot.kind === "waiting" ? findEntry(state.queue, slot.entryId) : null;
      if (waitingEntry?.kind !== "track" || waitingEntry.workId !== input.workId) return settled;
      return {
        ...settled,
        status: "error",
        error: { kind: "preparation", message: input.message },
      };
    }
  }
}

function prunePreparations(state: PlaybackState): PlaybackState {
  const workIds = new Set(
    state.queue.entries.flatMap((entry) => (entry.kind === "track" ? [entry.workId] : [])),
  );
  if (Object.keys(state.preparations).every((workId) => workIds.has(workId))) return state;
  const preparations = Object.fromEntries(
    Object.entries(state.preparations).filter(([workId]) => workIds.has(workId)),
  );
  return { ...state, preparations };
}

/** 鳴らしている間に、次に鳴らす項目の作品を先回りで準備する。通信エラーだった作品は頼み直さない */
function prefetchUpcoming(state: PlaybackState, out: Out): PlaybackState {
  if (state.slot.kind !== "loaded") return state;
  for (const entry of upcoming(state.queue)) {
    const resolution = resolveEntry(entry, state.preparations);
    if (resolution.kind === "unplayable") continue;
    if (resolution.kind !== "unprepared" || resolution.failed || entry.kind !== "track") {
      return state;
    }
    return requestPreparation(state, out, entry.workId);
  }
  return state;
}

function slotEntryId(slot: EngineSlot): EntryId | null {
  if (slot.kind === "loaded") return slot.track.entry.id;
  return slot.kind === "waiting" ? slot.entryId : null;
}

/** キュー・現在位置・準備の結果・載っているトラックのどれかが変わったか（位置だけの更新では false） */
function changesQueueContext(before: PlaybackState, after: PlaybackState): boolean {
  return (
    before.queue !== after.queue ||
    before.preparations !== after.preparations ||
    before.slot.kind !== after.slot.kind ||
    slotEntryId(before.slot) !== slotEntryId(after.slot)
  );
}

export function transition(state: PlaybackState, input: PlaybackInput): PlaybackTransition {
  const out: Out = { commands: [], events: [] };
  let next = reduce(state, input, out);
  if (changesQueueContext(state, next)) {
    if (state.queue.cursorId !== null && next.queue.cursorId !== state.queue.cursorId) {
      next = { ...next, nextInsertAnchor: null };
    }
    next = prefetchUpcoming(prunePreparations(next), out);
    const listChanged =
      next.queue.entries !== state.queue.entries || next.queue.repeat !== state.queue.repeat;
    if (listChanged || next.queue.cursorId !== state.queue.cursorId) {
      out.events.push({ type: "queueChanged", listChanged });
    }
  }
  return { state: next, commands: out.commands, events: out.events };
}
