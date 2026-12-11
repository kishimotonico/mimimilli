import { reusesAsset, toAudioSec, type LoadedTrack } from "./entryResolution";
import { candidatesFrom, decideMove, type MoveDecision } from "./moveDecision";
import type { CheckpointReason, PlaybackCommand, PlaybackEvent } from "./playbackMachine";
import {
  EMPTY_PHASE,
  NO_AB,
  isActive,
  loadedOf,
  type Awaiting,
  type PlaybackPhase,
  type PlaybackState,
} from "./playbackState";
import { requestPreparation } from "./preparationLedger";
import { findEntry, type Queue, type QueueEntry } from "./queue";

/** 1つの入力で出す命令と出来事。出した順に並ぶ */
export interface Effects {
  commands: PlaybackCommand[];
  events: PlaybackEvent[];
}

export function withPhase(state: PlaybackState, phase: PlaybackPhase): PlaybackState {
  return { ...state, phase };
}

/** 載っているトラックの位置を続きからとして知らせる。終端で止まっている間と、位置が信用できない間は出さない */
export function checkpoint(state: PlaybackState, fx: Effects, reason: CheckpointReason): void {
  const loaded = loadedOf(state.phase);
  if (!loaded || !loaded.engineReady) return;
  if (state.phase.kind === "ended" && state.phase.atEnd) return;
  fx.events.push({
    type: "checkpoint",
    reason,
    track: loaded.track,
    positionSec: state.positionSec,
  });
}

/** engine に載っているものを止める。鳴っていなければ何も出さない */
function silence(state: PlaybackState, fx: Effects): void {
  if (loadedOf(state.phase) && isActive(state.phase)) fx.commands.push({ type: "pause" });
}

export function prepare(state: PlaybackState, fx: Effects, workId: string): PlaybackState {
  const { ledger, command } = requestPreparation(state.preparations, workId);
  fx.commands.push(command);
  return { ...state, preparations: ledger };
}

export function loadTrack(
  state: PlaybackState,
  fx: Effects,
  track: LoadedTrack,
  positionSec: number,
  autoplay: boolean,
  announce = true,
): PlaybackState {
  const previous = loadedOf(state.phase);
  const reuses = previous !== null && previous.engineReady && reusesAsset(previous.track, track);
  fx.commands.push({
    type: "load",
    track,
    audioSec: toAudioSec(positionSec, track.media),
    autoplay,
    reusesAsset: reuses,
  });
  if (announce) fx.events.push({ type: "entered", track });
  const loaded = {
    track,
    engineReady: reuses,
    fileDurationSec: reuses ? previous.fileDurationSec : null,
    abRepeat: NO_AB,
  };
  const kind = !autoplay
    ? "paused"
    : reuses && state.phase.kind === "playing"
      ? "playing"
      : "loading";
  return {
    ...state,
    queue: { ...state.queue, cursorId: track.entry.id },
    phase: { kind, loaded },
    positionSec,
  };
}

function awaitEntry(
  state: PlaybackState,
  fx: Effects,
  entry: QueueEntry,
  positionSec: number,
  autoplay: boolean,
  awaiting: Awaiting,
): PlaybackState {
  silence(state, fx);
  return {
    ...state,
    queue: { ...state.queue, cursorId: entry.id },
    phase: { kind: "awaiting", awaiting, autoplay },
    positionSec,
  };
}

export interface MoveOptions {
  autoplay: boolean;
  direction: Awaiting["direction"];
  returnTo?: Awaiting["returnTo"];
}

/** 決めた移り先へ移る。飛ばした項目を知らせ、移り先が無ければ null */
export function applyMove(
  state: PlaybackState,
  fx: Effects,
  decision: MoveDecision,
  options: MoveOptions,
): PlaybackState | null {
  if (decision.skipped.length > 0) {
    fx.events.push({ type: "unplayableSkipped", entries: decision.skipped });
  }
  const { target } = decision;
  switch (target.kind) {
    case "none":
      return null;
    case "load":
      return loadTrack(state, fx, target.track, target.positionSec, options.autoplay);
    case "await": {
      const waiting = awaitEntry(state, fx, target.entry, target.positionSec, options.autoplay, {
        direction: options.direction,
        returnTo: options.returnTo ?? null,
      });
      return target.prepareWorkId === null ? waiting : prepare(waiting, fx, target.prepareWorkId);
    }
  }
}

/** 候補の中で最初に鳴らせる項目へ移る。決めてすぐ移るとき用 */
export function moveTo(
  state: PlaybackState,
  fx: Effects,
  candidates: readonly QueueEntry[],
  positionSec: number,
  options: MoveOptions,
): PlaybackState | null {
  return applyMove(
    state,
    fx,
    decideMove(candidates, state.preparations.works, positionSec),
    options,
  );
}

/** 鳴らせる項目が無く、今の位置で終わる */
function exhaust(state: PlaybackState, fx: Effects): PlaybackState {
  silence(state, fx);
  return withPhase(state, { kind: "exhausted" });
}

export function startFromCursor(
  state: PlaybackState,
  fx: Effects,
  autoplay: boolean,
): PlaybackState {
  if (state.queue.cursorId === null) return state;
  return (
    moveTo(
      state,
      fx,
      candidatesFrom(state.queue, state.queue.cursorId, "forward"),
      state.positionSec,
      {
        autoplay,
        direction: "forward",
      },
    ) ?? exhaust(state, fx)
  );
}

/** 何も読み込まず、現在位置で待つ */
export function parkAt(
  state: PlaybackState,
  fx: Effects,
  queue: Queue,
  positionSec: number,
): PlaybackState {
  silence(state, fx);
  return {
    ...state,
    queue,
    phase: queue.entries.length === 0 ? EMPTY_PHASE : { kind: "parked" },
    positionSec,
    consecutiveFailures: 0,
  };
}

/** 待機に入り、現在の項目が作品のトラックなら、バーに長さと秒が出るよう作品を準備しておく */
export function parkAndPrepare(
  state: PlaybackState,
  fx: Effects,
  queue: Queue,
  positionSec: number,
): PlaybackState {
  const parked = parkAt(state, fx, queue, positionSec);
  const entry = findEntry(parked.queue, parked.queue.cursorId);
  if (entry?.kind !== "track" || parked.preparations.works[entry.workId]) return parked;
  return prepare(parked, fx, entry.workId);
}

/** 準備を待っていた項目を諦め、移る前の項目と秒へ戻って待機する。戻り先が無ければ null */
export function returnFromAwaiting(state: PlaybackState, awaiting: Awaiting): PlaybackState | null {
  const { returnTo } = awaiting;
  if (!returnTo || !findEntry(state.queue, returnTo.entryId)) return null;
  return {
    ...state,
    queue: { ...state.queue, cursorId: returnTo.entryId },
    phase: { kind: "parked" },
    positionSec: returnTo.positionSec,
  };
}

/** 準備を待っていた項目の作品について結果が出た。待っていた向きにもう一度移り先を探す */
export function resumeAwaiting(state: PlaybackState, fx: Effects, workId: string): PlaybackState {
  const { phase } = state;
  if (phase.kind !== "awaiting") return state;
  const entry = findEntry(state.queue, state.queue.cursorId);
  if (entry?.kind !== "track" || entry.workId !== workId) return state;
  const settled = withPhase(state, { kind: "parked" });
  const { direction, returnTo } = phase.awaiting;
  return (
    moveTo(settled, fx, candidatesFrom(state.queue, entry.id, direction), state.positionSec, {
      autoplay: phase.autoplay,
      direction,
      returnTo,
    }) ??
    returnFromAwaiting(settled, phase.awaiting) ??
    withPhase(settled, { kind: "exhausted" })
  );
}
