import type { AudioEngineError } from "../../../shared/model/audioEngineError";
import { mediaDurationSec, resolveEntry, type LoadedTrack } from "./entryResolution";
import { decideMove, upcoming } from "./moveDecision";
import { EMPTY_LEDGER, type PreparationLedger } from "./preparationLedger";
import { emptyQueue, findEntry, type EntryId, type Queue, type QueueEntry } from "./queue";

export interface AbRepeatRange {
  a: number | null;
  b: number | null;
}

/** AB区間が実際に成立している（ループ発動条件）かを判定する。 */
export function isAbRepeatEstablished(
  abRepeat: AbRepeatRange,
): abRepeat is { a: number; b: number } {
  return abRepeat.a !== null && abRepeat.b !== null && abRepeat.a < abRepeat.b;
}

/** engine に読み込んだトラックと、engine から知らされた事実 */
export interface Loaded {
  track: LoadedTrack;
  /** メタデータが読め、初回シークが済んで engine の位置が信用できるか */
  engineReady: boolean;
  /** engine が知らせたファイル全体の長さ */
  fileDurationSec: number | null;
  abRepeat: AbRepeatRange;
}

/** 現在の項目の作品の準備を待っている。engine には何も載っていない */
export interface Awaiting {
  /** 準備の結果、再生できなかったときに次を探す向き */
  direction: "forward" | "backward";
  /** 後ろ向きに移って鳴らせる項目が無かったときに戻る先 */
  returnTo: { entryId: EntryId; positionSec: number } | null;
}

/**
 * 再生の相。準備待ち・読み込んだ相は、キューの現在の項目についてのもの。
 * empty はキューが空、parked は読み込まずに現在の項目で待っている
 */
export type PlaybackPhase =
  | { kind: "empty" }
  | { kind: "parked" }
  | { kind: "awaiting"; awaiting: Awaiting; autoplay: boolean }
  | { kind: "loading"; loaded: Loaded }
  | { kind: "playing"; loaded: Loaded }
  | { kind: "paused"; loaded: Loaded }
  /** トラックの終わりで止まり、次に鳴らせる項目が無い。atEnd の間は、再生すると頭から鳴らす */
  | { kind: "ended"; loaded: Loaded; atEnd: boolean }
  /** 鳴らせる項目が無く、何も読み込まずに止まった */
  | { kind: "exhausted" }
  | { kind: "engineFailed"; loaded: Loaded; error: AudioEngineError }
  | { kind: "preparationFailed"; awaiting: Awaiting; message: string };

export type LoadedPhase = Extract<PlaybackPhase, { loaded: Loaded }>;

export type PlaybackStatus = "idle" | "loading" | "playing" | "paused" | "ended" | "error";

export type PlaybackError =
  | { kind: "engine"; error: AudioEngineError }
  | { kind: "preparation"; message: string };

export interface SavedQueue {
  queue: Queue;
  positionSec: number;
}

export interface PlaybackState {
  queue: Queue;
  phase: PlaybackPhase;
  /** トラック相対の秒。読み込む前は、読み込んだときに始める位置 */
  positionSec: number;
  preparations: PreparationLedger;
  consecutiveFailures: number;
  /** 「次に再生」で直前に入れた最後の項目。現在の項目が変わるか、並べ替えるか、キューを置き換えたら忘れる */
  nextInsertAnchor: EntryId | null;
  /** 置き換え・停止の直前のキュー。「前のキューに戻す」で戻す */
  previousQueue: SavedQueue | null;
}

export const EMPTY_PHASE: PlaybackPhase = { kind: "empty" };
export const NO_AB: AbRepeatRange = { a: null, b: null };

export function initialPlaybackState(): PlaybackState {
  return {
    queue: emptyQueue(),
    phase: EMPTY_PHASE,
    positionSec: 0,
    preparations: EMPTY_LEDGER,
    consecutiveFailures: 0,
    nextInsertAnchor: null,
    previousQueue: null,
  };
}

/** 連続して読み込めなかったら止める件数。全部読めないときに飛ばし続けないため */
export const MAX_CONSECUTIVE_FAILURES = 2;
/** 「前へ」でトラックの頭へ戻すか前の項目へ移るかの境目 */
export const PREVIOUS_RESTART_THRESHOLD_SEC = 3;

export function statusOf(phase: PlaybackPhase): PlaybackStatus {
  switch (phase.kind) {
    case "empty":
      return "idle";
    case "parked":
    case "paused":
      return "paused";
    case "awaiting":
      return phase.autoplay ? "loading" : "paused";
    case "loading":
      return "loading";
    case "playing":
      return "playing";
    case "ended":
    case "exhausted":
      return "ended";
    case "engineFailed":
    case "preparationFailed":
      return "error";
  }
}

export function errorOf(phase: PlaybackPhase): PlaybackError | null {
  if (phase.kind === "engineFailed") return { kind: "engine", error: phase.error };
  if (phase.kind === "preparationFailed") return { kind: "preparation", message: phase.message };
  return null;
}

export function isActiveStatus(status: PlaybackStatus): boolean {
  return status === "playing" || status === "loading";
}

export function isActive(phase: PlaybackPhase): boolean {
  return isActiveStatus(statusOf(phase));
}

export function isLoadedPhase(phase: PlaybackPhase): phase is LoadedPhase {
  switch (phase.kind) {
    case "loading":
    case "playing":
    case "paused":
    case "ended":
    case "engineFailed":
      return true;
    case "empty":
    case "parked":
    case "awaiting":
    case "exhausted":
    case "preparationFailed":
      return false;
  }
}

export function loadedOf(phase: PlaybackPhase): Loaded | null {
  return isLoadedPhase(phase) ? phase.loaded : null;
}

export function awaitingOf(phase: PlaybackPhase): Awaiting | null {
  return phase.kind === "awaiting" || phase.kind === "preparationFailed" ? phase.awaiting : null;
}

/** 今のトラックの長さ。読み込む前は準備済みの作品の記載から引く。未知は null */
export function durationOf(state: PlaybackState): number | null {
  const loaded = loadedOf(state.phase);
  if (loaded) return mediaDurationSec(loaded.track.media, loaded.fileDurationSec);
  const entry = findEntry(state.queue, state.queue.cursorId);
  if (!entry) return null;
  const resolution = resolveEntry(entry, state.preparations.works);
  return resolution.kind === "ready" ? mediaDurationSec(resolution.track.media, null) : null;
}

/** 「次へ」で移る項目。鳴らせない項目は飛ばす */
export function nextEntry(state: PlaybackState): QueueEntry | null {
  const { target } = decideMove(upcoming(state.queue), state.preparations.works, 0);
  if (target.kind === "load") return target.track.entry;
  return target.kind === "await" ? target.entry : null;
}

export function hasNextEntry(state: PlaybackState): boolean {
  return nextEntry(state) !== null;
}
