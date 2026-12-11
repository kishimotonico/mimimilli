import type { AudioEngineError } from "../../../shared/model/audioEngineError";
import type { LoadedTrack } from "./entryResolution";
import type { PreparationInput, PreparedWork, PrepareWorkCommand } from "./preparationLedger";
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
