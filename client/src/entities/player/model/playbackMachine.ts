import type { AudioEngineError } from "../../../shared/model/audioEngineError";
import type { LoadedTrack } from "./entryResolution";
import { upcoming } from "./moveDecision";
import { prepare, type Effects } from "./playbackMove";
import { awaitingOf, loadedOf, type PlaybackState } from "./playbackState";
import { reduceEngine, reducePreparation, reduceTransport } from "./playbackTransport";
import {
  prefetchTarget,
  prunePreparations,
  type PreparationInput,
  type PreparedWork,
  type PrepareWorkCommand,
} from "./preparationLedger";
import { reduceQueueEdit } from "./queueEditing";
import type { EntryId, Queue, QueueEntry, RepeatMode } from "./queue";

export type CheckpointReason =
  | "interval"
  | "pause"
  | "stop"
  | "leave"
  | "error"
  | "flush"
  | "pagehide";

export type InsertAt = "next" | "end";

/** キューの列・現在位置・リピートを変える入力 */
export type QueueEditInput =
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
  | { type: "insert"; entries: readonly QueueEntry[]; at: InsertAt }
  | { type: "move"; entryIds: readonly EntryId[]; beforeId: EntryId | null }
  /** キューの中の項目を「次に再生」の位置へ動かす */
  | { type: "moveNext"; entryIds: readonly EntryId[] }
  | { type: "remove"; entryIds: readonly EntryId[] }
  | { type: "removeAfterCursor" }
  | { type: "removeUnplayable" }
  | { type: "stop" }
  | { type: "forgetPrevious" }
  | { type: "setRepeat"; repeat: RepeatMode };

/** 移動・再生の操作 */
export type TransportInput =
  | { type: "jump"; entryId: EntryId }
  | { type: "next" }
  | { type: "previous" }
  | { type: "play" }
  | { type: "pause" }
  | { type: "toggle" }
  | { type: "seek"; positionSec: number }
  | { type: "setAbPoint"; point: "a" | "b"; positionSec: number }
  | { type: "clearAb" }
  | { type: "retry" }
  | { type: "dismissError" }
  | { type: "tick" }
  | { type: "flush"; reason: "flush" | "pagehide" };

/** engine からの知らせ */
export type EngineInput =
  | { type: "audioPlaying" }
  | { type: "audioPaused" }
  | { type: "audioReady" }
  | { type: "audioTimeChanged"; audioSec: number }
  | { type: "audioDurationChanged"; durationSec: number }
  | { type: "audioEnded" }
  | { type: "audioFailed"; error: AudioEngineError };

export type PlaybackInput = QueueEditInput | TransportInput | EngineInput | PreparationInput;

/** audioSec はファイル内の絶対秒 */
export type EngineCommand =
  | {
      type: "load";
      track: LoadedTrack;
      audioSec: number;
      autoplay: boolean;
      /** 読み込み済みの音源を使い、シークだけで移る */
      reusesAsset: boolean;
    }
  | { type: "play" }
  | { type: "pause" }
  | { type: "seek"; audioSec: number };

export type PlaybackCommand = EngineCommand | PrepareWorkCommand;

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

function reduce(state: PlaybackState, input: PlaybackInput, fx: Effects): PlaybackState {
  switch (input.type) {
    case "replace":
    case "restore":
    case "restorePrevious":
    case "insert":
    case "move":
    case "moveNext":
    case "remove":
    case "removeAfterCursor":
    case "removeUnplayable":
    case "stop":
    case "forgetPrevious":
    case "setRepeat":
      return reduceQueueEdit(state, input, fx);
    case "jump":
    case "next":
    case "previous":
    case "play":
    case "pause":
    case "toggle":
    case "seek":
    case "setAbPoint":
    case "clearAb":
    case "retry":
    case "dismissError":
    case "tick":
    case "flush":
      return reduceTransport(state, input, fx);
    case "audioPlaying":
    case "audioPaused":
    case "audioReady":
    case "audioTimeChanged":
    case "audioDurationChanged":
    case "audioEnded":
    case "audioFailed":
      return reduceEngine(state, input, fx);
    case "workPrepared":
    case "workPrepareFailed":
    case "workChanged":
      return reducePreparation(state, input, fx);
  }
}

/** engine に載っている、または準備を待っている項目 */
function heldEntryId(state: PlaybackState): string | null {
  const loaded = loadedOf(state.phase);
  if (loaded) return `loaded:${loaded.track.entry.id}`;
  return awaitingOf(state.phase) ? `awaiting:${state.queue.cursorId}` : null;
}

/** キュー・現在位置・準備の結果・載っているトラックのどれかが変わったか（位置だけの更新では false） */
function changesQueueContext(before: PlaybackState, after: PlaybackState): boolean {
  return (
    before.queue !== after.queue ||
    before.preparations.works !== after.preparations.works ||
    heldEntryId(before) !== heldEntryId(after)
  );
}

/** 鳴らしている間に、次に鳴らす項目の作品を先回りで準備する */
function prefetchUpcoming(state: PlaybackState, fx: Effects): PlaybackState {
  if (!loadedOf(state.phase)) return state;
  const workId = prefetchTarget(state.preparations, upcoming(state.queue));
  return workId === null ? state : prepare(state, fx, workId);
}

export function transition(state: PlaybackState, input: PlaybackInput): PlaybackTransition {
  const fx: Effects = { commands: [], events: [] };
  let next = reduce(state, input, fx);
  if (changesQueueContext(state, next)) {
    if (state.queue.cursorId !== null && next.queue.cursorId !== state.queue.cursorId) {
      next = { ...next, nextInsertAnchor: null };
    }
    const preparations = prunePreparations(next.preparations, next.queue.entries);
    if (preparations !== next.preparations) next = { ...next, preparations };
    next = prefetchUpcoming(next, fx);
    const listChanged =
      next.queue.entries !== state.queue.entries || next.queue.repeat !== state.queue.repeat;
    if (listChanged || next.queue.cursorId !== state.queue.cursorId) {
      fx.events.push({ type: "queueChanged", listChanged });
    }
  }
  return { state: next, commands: fx.commands, events: fx.events };
}
