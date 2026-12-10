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
  emptyQueue,
  entriesAfter,
  entriesBefore,
  findEntry,
  insertNext,
  appendEntries,
  moveEntries,
  removeEntries,
  entryIdsAfterCursor,
  type EntryId,
  type Queue,
  type QueueEntry,
  type RepeatMode,
} from "./queue";

export type PlaybackStatus = "idle" | "loading" | "playing" | "paused" | "ended" | "error";

export type PlaybackError =
  | { kind: "engine"; error: AudioEngineError }
  | { kind: "preparation"; message: string };

/** 作品の準備を待って読み込む項目 */
export interface PendingLoad {
  entryId: EntryId;
  positionSec: number;
  autoplay: boolean;
  /** 準備の結果、再生できなかったときに次を探す向き */
  direction: "forward" | "backward";
}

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
  durationSec: number | null;
  /** engine に読み込んだトラック */
  loaded: LoadedTrack | null;
  /** メタデータが読め、初回シークが済んで engine の位置が信用できるか */
  engineReady: boolean;
  /** トラックの終端に達して止まっているか */
  trackEnded: boolean;
  /** engine が知らせたファイル全体の長さ */
  fileDurationSec: number | null;
  pending: PendingLoad | null;
  preparations: Preparations;
  error: PlaybackError | null;
  consecutiveFailures: number;
  abRepeat: AbRepeatRange;
  settings: PlaybackSettings;
  /** 「次に再生」で直前に入れた最後の項目。現在の項目が変わるか、キューを置き換えたら忘れる */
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

export function initialPlaybackState(
  settings: PlaybackSettings = DEFAULT_PLAYBACK_SETTINGS,
): PlaybackState {
  return {
    queue: emptyQueue(),
    status: "idle",
    positionSec: 0,
    durationSec: null,
    loaded: null,
    engineReady: false,
    trackEnded: false,
    fileDurationSec: null,
    pending: null,
    preparations: {},
    error: null,
    consecutiveFailures: 0,
    abRepeat: { a: null, b: null },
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
  | { type: "remove"; entryIds: readonly EntryId[] }
  | { type: "removeAfterCursor" }
  | { type: "removeUnplayable" }
  | { type: "stop" }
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
  | { type: "engineReleased" }
  | { type: "workPrepared"; requestId: number; work: PreparedWork }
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
  /** 自然に聴き終えた。次へ・エラーで離れたときは出ない */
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

const NO_AB: AbRepeatRange = { a: null, b: null };

export function isActiveStatus(status: PlaybackStatus): boolean {
  return status === "playing" || status === "loading";
}

/** 今の engine の位置を続きからとして書いてよいか。読み込み前・終端に達した後は書かない */
export function canCheckpoint(state: PlaybackState): boolean {
  return state.loaded !== null && state.engineReady && !state.trackEnded;
}

function checkpoint(state: PlaybackState, out: Out, reason: CheckpointReason): void {
  if (!canCheckpoint(state) || !state.loaded) return;
  out.events.push({
    type: "checkpoint",
    reason,
    track: state.loaded,
    positionSec: state.positionSec,
  });
}

/** engine から外し、何も読み込んでいない状態にする */
function unload(state: PlaybackState, out: Out): PlaybackState {
  if (state.loaded && isActiveStatus(state.status)) out.commands.push({ type: "pause" });
  return {
    ...state,
    loaded: null,
    engineReady: false,
    trackEnded: false,
    fileDurationSec: null,
    pending: null,
    durationSec: null,
    error: null,
    abRepeat: NO_AB,
  };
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
): PlaybackState {
  const reuses = state.engineReady && reusesAsset(state.loaded, track);
  const fileDurationSec = reuses ? state.fileDurationSec : null;
  out.commands.push({
    type: "load",
    track,
    audioSec: toAudioSec(positionSec, track.media),
    autoplay,
    reusesAsset: reuses,
    playbackRate: state.settings.playbackRate,
  });
  out.events.push({ type: "entered", track });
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
    durationSec: mediaDurationSec(track.media, fileDurationSec),
    loaded: track,
    engineReady: reuses,
    trackEnded: false,
    fileDurationSec,
    pending: null,
    error: null,
    abRepeat: NO_AB,
  };
}

interface MoveOptions {
  positionSec: number;
  autoplay: boolean;
  direction: "forward" | "backward";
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
  if (resolution.kind === "ready") {
    return loadTrack(state, out, resolution.track, options.positionSec, options.autoplay);
  }
  const waiting: PlaybackState = {
    ...unload(state, out),
    queue: { ...state.queue, cursorId: entry.id },
    status: options.autoplay ? "loading" : "paused",
    positionSec: options.positionSec,
    pending: {
      entryId: entry.id,
      positionSec: options.positionSec,
      autoplay: options.autoplay,
      direction: options.direction,
    },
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
  const parked = unload(state, out);
  return {
    ...parked,
    queue,
    status: queue.entries.length === 0 ? "idle" : "paused",
    positionSec,
    consecutiveFailures: 0,
  };
}

function saved(state: PlaybackState): SavedQueue | null {
  return state.queue.entries.length === 0
    ? null
    : { queue: state.queue, positionSec: state.positionSec };
}

function finishTrack(state: PlaybackState, out: Out, virtualEnd: boolean): PlaybackState {
  const loaded = state.loaded;
  if (!loaded || state.trackEnded) return state;
  if (state.queue.repeat === "track") {
    out.commands.push({ type: "seek", audioSec: mediaStart(loaded.media) }, { type: "play" });
    return { ...state, status: "playing", positionSec: 0 };
  }
  out.events.push({ type: "finished", track: loaded });
  const candidates = upcoming(state.queue);
  const firstPlayable = candidates
    .map((entry) => resolveEntry(entry, state.preparations))
    .find((resolution) => resolution.kind !== "unplayable");
  const continuesAsset =
    firstPlayable?.kind === "ready" && sharesAsset(loaded, firstPlayable.track);
  // 準備を待つときは unload が止める
  const waits = firstPlayable !== undefined && firstPlayable.kind !== "ready";
  if (virtualEnd && !continuesAsset && !waits) out.commands.push({ type: "pause" });
  const ended: PlaybackState = { ...state, trackEnded: true };
  const moved = moveTo(ended, out, candidates, {
    positionSec: 0,
    autoplay: true,
    direction: "forward",
  });
  return moved ?? { ...ended, status: "ended" };
}

function reduceAudioTime(state: PlaybackState, out: Out, audioSec: number): PlaybackState {
  const loaded = state.loaded;
  if (!loaded || !state.engineReady) return state;
  const durationSec = mediaDurationSec(loaded.media, state.fileDurationSec);
  const reachedEnd = hasReachedMediaEnd(audioSec, loaded.media);
  const positionSec = toRelativeSec(audioSec, loaded.media, durationSec);
  const { abRepeat } = state;
  if (isAbRepeatEstablished(abRepeat) && positionSec >= abRepeat.b) {
    out.commands.push({ type: "seek", audioSec: toAudioSec(abRepeat.a, loaded.media) });
    return { ...state, positionSec: abRepeat.a };
  }
  if (reachedEnd) return finishTrack({ ...state, positionSec }, out, true);
  return { ...state, positionSec, trackEnded: false };
}

function onPreparationSettled(state: PlaybackState, out: Out, workId: string): PlaybackState {
  const pending = state.pending;
  if (!pending) return state;
  const entry = findEntry(state.queue, pending.entryId);
  if (entry?.kind !== "track" || entry.workId !== workId) return state;
  const waiting = { ...state, pending: null };
  return (
    moveTo(
      waiting,
      out,
      candidatesFrom(state.queue, pending.entryId, pending.direction),
      pending,
    ) ?? endAt(waiting, out)
  );
}

function reduceFailure(state: PlaybackState, out: Out, error: AudioEngineError): PlaybackState {
  const loaded = state.loaded;
  if (!loaded || state.status === "idle" || state.status === "ended") return state;
  checkpoint(state, out, "error");
  const consecutiveFailures = state.consecutiveFailures + 1;
  const failed: PlaybackState = { ...state, engineReady: false };
  const stop = (): PlaybackState => {
    out.events.push({ type: "trackFailed", track: loaded, skipped: false });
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
  out.events.push({ type: "trackFailed", track: loaded, skipped: true });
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

function reduce(state: PlaybackState, input: PlaybackInput, out: Out): PlaybackState {
  switch (input.type) {
    case "replace": {
      if (!input.entries.some((entry) => entry.id === input.cursorId)) return state;
      checkpoint(state, out, "leave");
      const preparations: Record<string, ReturnType<typeof preparationOf>> = {};
      for (const work of input.works ?? []) preparations[work.id] = preparationOf(work);
      const replaced: PlaybackState = {
        ...state,
        queue: { entries: input.entries, cursorId: input.cursorId, repeat: state.queue.repeat },
        preparations,
        previousQueue: saved(state) ?? state.previousQueue,
        nextInsertAnchor: null,
        consecutiveFailures: 0,
        positionSec: input.positionSec ?? 0,
      };
      return startFromCursor(replaced, out, true);
    }
    case "restore":
      return parkAt({ ...state, preparations: {} }, out, input.queue, input.positionSec);
    case "restorePrevious": {
      const previous = state.previousQueue;
      if (!previous) return state;
      checkpoint(state, out, "leave");
      return parkAt(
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
      return wasEmpty ? parkAt(next, out, inserted.queue, 0) : next;
    }
    case "move": {
      const queue = moveEntries(state.queue, input.entryIds, input.beforeId);
      return queue === state.queue ? state : { ...state, queue };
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
    case "jump": {
      if (!findEntry(state.queue, input.entryId)) return state;
      if (input.entryId === state.queue.cursorId && state.loaded) {
        if (!isActiveStatus(state.status)) out.commands.push({ type: "play" });
        return state;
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
    case "next": {
      const candidates = upcoming(state.queue);
      const probe: Out = { commands: [], events: [] };
      const options = {
        positionSec: 0,
        autoplay: isActiveStatus(state.status),
        direction: "forward" as const,
      };
      if (!moveTo(state, probe, candidates, options)) return state;
      checkpoint(state, out, "leave");
      return moveTo({ ...state, consecutiveFailures: 0 }, out, candidates, options)!;
    }
    case "previous": {
      const restart = (): PlaybackState => {
        if (!state.loaded) return { ...state, positionSec: 0 };
        out.commands.push({ type: "seek", audioSec: mediaStart(state.loaded.media) });
        return { ...state, positionSec: 0, trackEnded: false };
      };
      if (state.positionSec > PREVIOUS_RESTART_THRESHOLD_SEC || state.queue.cursorId === null) {
        return restart();
      }
      const candidates = entriesBefore(state.queue, state.queue.cursorId);
      const options = {
        positionSec: 0,
        autoplay: isActiveStatus(state.status),
        direction: "backward" as const,
      };
      if (!moveTo(state, { commands: [], events: [] }, candidates, options)) return restart();
      checkpoint(state, out, "leave");
      return moveTo({ ...state, consecutiveFailures: 0 }, out, candidates, options)!;
    }
    case "setRepeat":
      return input.repeat === state.queue.repeat
        ? state
        : { ...state, queue: { ...state.queue, repeat: input.repeat } };
    case "play": {
      if (state.pending) {
        return { ...state, status: "loading", pending: { ...state.pending, autoplay: true } };
      }
      if (state.status === "ended" && state.loaded) {
        const moved = moveTo(state, out, upcoming(state.queue), {
          positionSec: 0,
          autoplay: true,
          direction: "forward",
        });
        if (moved) return moved;
      }
      if (state.loaded) {
        out.commands.push({ type: "play" });
        return state;
      }
      return startFromCursor({ ...state, consecutiveFailures: 0 }, out, true);
    }
    case "pause":
      if (state.pending) {
        return { ...state, status: "paused", pending: { ...state.pending, autoplay: false } };
      }
      if (state.loaded) out.commands.push({ type: "pause" });
      return state;
    case "toggle":
      return reduce(state, { type: isActiveStatus(state.status) ? "pause" : "play" }, out);
    case "seek": {
      if (state.queue.cursorId === null) return state;
      const positionSec = Math.max(
        0,
        Math.min(input.positionSec, state.durationSec ?? Number.POSITIVE_INFINITY),
      );
      if (state.loaded) {
        out.commands.push({ type: "seek", audioSec: toAudioSec(positionSec, state.loaded.media) });
      }
      return { ...state, positionSec, trackEnded: false };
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
      const points = { ...state.abRepeat, [input.point]: input.positionSec };
      const abRepeat =
        points.a !== null && points.b !== null && points.a > points.b
          ? { a: points.b, b: points.a }
          : points;
      return { ...state, abRepeat };
    }
    case "clearAb":
      return { ...state, abRepeat: NO_AB };
    case "retry": {
      if (state.status !== "error") return state;
      const retrying = { ...state, error: null, consecutiveFailures: 0 };
      if (state.pending) {
        const entry = findEntry(state.queue, state.pending.entryId);
        if (entry?.kind !== "track") return state;
        return requestPreparation(
          { ...retrying, status: "loading", pending: { ...state.pending, autoplay: true } },
          out,
          entry.workId,
        );
      }
      if (!state.loaded) return state;
      return loadTrack(
        { ...retrying, engineReady: false },
        out,
        state.loaded,
        state.positionSec,
        true,
      );
    }
    case "dismissError":
      if (state.status !== "error") return state;
      return {
        ...state,
        status: "paused",
        error: null,
        consecutiveFailures: 0,
        pending: null,
      };
    case "tick":
      if (state.status === "playing") checkpoint(state, out, "interval");
      return state;
    case "flush":
      checkpoint(state, out, input.reason);
      return state;
    case "audioPlaying": {
      if (!state.loaded || state.pending) return state;
      const playing: PlaybackState = {
        ...state,
        status: "playing",
        error: null,
        consecutiveFailures: 0,
      };
      if (!state.trackEnded) return playing;
      out.commands.push({ type: "seek", audioSec: mediaStart(state.loaded.media) });
      return { ...playing, trackEnded: false, positionSec: 0 };
    }
    case "audioPaused":
      if (
        !state.loaded ||
        state.pending ||
        state.trackEnded ||
        state.status === "ended" ||
        state.status === "error"
      ) {
        return state;
      }
      checkpoint(state, out, "pause");
      return { ...state, status: "paused" };
    case "audioReady":
      return state.loaded && !state.engineReady ? { ...state, engineReady: true } : state;
    case "audioTimeChanged":
      return reduceAudioTime(state, out, input.audioSec);
    case "audioDurationChanged":
      if (!state.loaded) return state;
      return {
        ...state,
        fileDurationSec: input.durationSec,
        durationSec: mediaDurationSec(state.loaded.media, input.durationSec),
      };
    case "audioEnded":
      return finishTrack(state, out, false);
    case "audioFailed":
      return reduceFailure(state, out, input.error);
    case "engineReleased":
      return {
        ...state,
        loaded: null,
        engineReady: false,
        trackEnded: false,
        fileDurationSec: null,
      };
    case "workPrepared": {
      const current = state.preparations[input.work.id];
      if (current?.status !== "pending" || current.requestId !== input.requestId) return state;
      const settled = {
        ...state,
        preparations: { ...state.preparations, [input.work.id]: preparationOf(input.work) },
      };
      return onPreparationSettled(settled, out, input.work.id);
    }
    case "workPrepareFailed": {
      const current = state.preparations[input.workId];
      if (current?.status !== "pending" || current.requestId !== input.requestId) return state;
      if (input.reason === "unavailable") {
        const settled = {
          ...state,
          preparations: {
            ...state.preparations,
            [input.workId]: { status: "unavailable" as const },
          },
        };
        return onPreparationSettled(settled, out, input.workId);
      }
      const cleared = {
        ...state,
        preparations: Object.fromEntries(
          Object.entries(state.preparations).filter(([workId]) => workId !== input.workId),
        ),
      };
      const pendingEntry = state.pending && findEntry(state.queue, state.pending.entryId);
      if (pendingEntry?.kind !== "track" || pendingEntry.workId !== input.workId) return cleared;
      return {
        ...cleared,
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
  const keys = Object.keys(state.preparations);
  if (keys.every((workId) => workIds.has(workId))) return state;
  const preparations = Object.fromEntries(
    Object.entries(state.preparations).filter(([workId]) => workIds.has(workId)),
  );
  return { ...state, preparations };
}

/** 鳴らしている間に、次に鳴らす項目の作品を先回りで準備する */
function prefetchUpcoming(state: PlaybackState, out: Out): PlaybackState {
  if (!state.loaded || state.pending) return state;
  const next = upcoming(state.queue).find(
    (entry) => resolveEntry(entry, state.preparations).kind !== "unplayable",
  );
  if (next?.kind !== "track" || resolveEntry(next, state.preparations).kind !== "unprepared") {
    return state;
  }
  return requestPreparation(state, out, next.workId);
}

export function transition(state: PlaybackState, input: PlaybackInput): PlaybackTransition {
  const out: Out = { commands: [], events: [] };
  let next = reduce(state, input, out);
  if (next !== state) {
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
