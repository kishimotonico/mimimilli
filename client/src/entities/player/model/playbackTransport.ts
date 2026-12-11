import type { AudioEngineError } from "../../../shared/model/audioEngineError";
import {
  hasReachedMediaEnd,
  mediaStart,
  sharesAsset,
  toAudioSec,
  toRelativeSec,
} from "./entryResolution";
import { candidatesFrom, decideMove, upcoming, type MoveDecision } from "./moveDecision";
import type { EngineInput, TransportInput } from "./playbackMachine";
import {
  applyMove,
  checkpoint,
  loadTrack,
  moveTo,
  prepare,
  resumeAwaiting,
  returnFromAwaiting,
  startFromCursor,
  withPhase,
  type Effects,
  type MoveOptions,
} from "./playbackMove";
import { isAbRepeatEstablished } from "./playerCoreState";
import {
  MAX_CONSECUTIVE_FAILURES,
  NO_AB,
  PREVIOUS_RESTART_THRESHOLD_SEC,
  durationOf,
  isActive,
  isLoadedPhase,
  loadedOf,
  type Loaded,
  type LoadedPhase,
  type PlaybackState,
} from "./playbackState";
import { isPreparing, reducePreparations, type PreparationInput } from "./preparationLedger";
import { entriesBefore, findEntry, type QueueEntry } from "./queue";

/** 読み込んだ相のまま、engine の事実だけを差し替える */
function withLoaded(
  state: PlaybackState,
  phase: LoadedPhase,
  patch: Partial<Loaded>,
): PlaybackState {
  return withPhase(state, { ...phase, loaded: { ...phase.loaded, ...patch } });
}

/** 終端で止まっている印を外す。位置を動かしたら、再生で頭へ戻さない */
function leaveEnd(phase: LoadedPhase): LoadedPhase {
  return phase.kind === "ended" && phase.atEnd ? { ...phase, atEnd: false } : phase;
}

function loadedPhaseOf(state: PlaybackState): LoadedPhase | null {
  return isLoadedPhase(state.phase) ? state.phase : null;
}

/** 今の項目を離れて移る。移り先が無ければ何もしない */
function step(
  state: PlaybackState,
  fx: Effects,
  candidates: readonly QueueEntry[],
  options: MoveOptions,
): PlaybackState | null {
  const decision = decideMove(candidates, state.preparations.works, 0);
  if (decision.target.kind === "none") return null;
  checkpoint(state, fx, "leave");
  return applyMove({ ...state, consecutiveFailures: 0 }, fx, decision, options);
}

function finishTrack(state: PlaybackState, fx: Effects, virtualEnd: boolean): PlaybackState {
  const phase = loadedPhaseOf(state);
  if (!phase || (phase.kind === "ended" && phase.atEnd)) return state;
  const { loaded } = phase;
  if (state.queue.repeat === "track") {
    fx.commands.push({ type: "seek", audioSec: mediaStart(loaded.track.media) }, { type: "play" });
    return { ...withPhase(state, { kind: "playing", loaded }), positionSec: 0 };
  }
  fx.events.push({ type: "finished", track: loaded.track });
  const decision = decideMove(upcoming(state.queue), state.preparations.works, 0);
  const { target } = decision;
  const continuesAsset = target.kind === "load" && sharesAsset(loaded.track, target.track);
  // 準備を待つときは、移るときに止める
  if (virtualEnd && !continuesAsset && target.kind !== "await") fx.commands.push({ type: "pause" });
  return (
    applyMove(state, fx, decision, { autoplay: true, direction: "forward" }) ??
    withPhase(state, { kind: "ended", loaded, atEnd: true })
  );
}

function reduceAudioTime(state: PlaybackState, fx: Effects, audioSec: number): PlaybackState {
  const phase = loadedPhaseOf(state);
  if (!phase || !phase.loaded.engineReady) return state;
  const { media } = phase.loaded.track;
  const positionSec = toRelativeSec(audioSec, media, durationOf(state));
  const { abRepeat } = phase.loaded;
  if (isAbRepeatEstablished(abRepeat) && positionSec >= abRepeat.b) {
    fx.commands.push({ type: "seek", audioSec: toAudioSec(abRepeat.a, media) });
    return { ...state, positionSec: abRepeat.a };
  }
  if (hasReachedMediaEnd(audioSec, media)) return finishTrack({ ...state, positionSec }, fx, true);
  return { ...withPhase(state, leaveEnd(phase)), positionSec };
}

function reduceFailure(state: PlaybackState, fx: Effects, error: AudioEngineError): PlaybackState {
  const phase = loadedPhaseOf(state);
  if (!phase || phase.kind === "ended") return state;
  checkpoint(state, fx, "error");
  const consecutiveFailures = state.consecutiveFailures + 1;
  const loaded = { ...phase.loaded, engineReady: false };
  const failed = withPhase(state, { ...phase, loaded });
  const decision: MoveDecision =
    consecutiveFailures >= MAX_CONSECUTIVE_FAILURES
      ? { target: { kind: "none" }, skipped: [] }
      : decideMove(upcoming(state.queue), state.preparations.works, 0);
  if (decision.target.kind === "none") {
    fx.events.push({ type: "trackFailed", track: loaded.track, skipped: false });
    return { ...withPhase(state, { kind: "engineFailed", loaded, error }), consecutiveFailures };
  }
  fx.events.push({ type: "trackFailed", track: phase.loaded.track, skipped: true });
  const moved = applyMove(failed, fx, decision, {
    autoplay: isActive(state.phase),
    direction: "forward",
  })!;
  return { ...moved, consecutiveFailures };
}

function retry(state: PlaybackState, fx: Effects): PlaybackState {
  const retrying: PlaybackState = { ...state, consecutiveFailures: 0 };
  const { phase } = state;
  if (phase.kind === "preparationFailed") {
    const entry = findEntry(state.queue, state.queue.cursorId);
    if (entry?.kind !== "track") return state;
    return prepare(
      withPhase(retrying, { kind: "awaiting", awaiting: phase.awaiting, autoplay: true }),
      fx,
      entry.workId,
    );
  }
  if (phase.kind === "engineFailed") {
    const loaded = { ...phase.loaded, engineReady: false };
    return loadTrack(
      withPhase(retrying, { ...phase, loaded }),
      fx,
      loaded.track,
      state.positionSec,
      true,
      false,
    );
  }
  return state;
}

function play(state: PlaybackState, fx: Effects): PlaybackState {
  const { phase } = state;
  switch (phase.kind) {
    case "engineFailed":
    case "preparationFailed":
      return retry(state, fx);
    case "awaiting": {
      const resumed = withPhase(state, { ...phase, autoplay: true });
      const entry = findEntry(state.queue, state.queue.cursorId);
      if (entry?.kind !== "track" || isPreparing(state.preparations, entry.workId)) return resumed;
      return prepare(resumed, fx, entry.workId);
    }
    case "ended": {
      const moved = moveTo(state, fx, upcoming(state.queue), 0, {
        autoplay: true,
        direction: "forward",
      });
      if (moved) return moved;
      fx.commands.push({ type: "play" });
      return state;
    }
    case "loading":
    case "playing":
    case "paused":
      fx.commands.push({ type: "play" });
      return state;
    case "empty":
      return state;
    case "parked":
    case "exhausted":
      return startFromCursor({ ...state, consecutiveFailures: 0 }, fx, true);
  }
}

function pause(state: PlaybackState, fx: Effects): PlaybackState {
  const { phase } = state;
  if (phase.kind === "awaiting") return withPhase(state, { ...phase, autoplay: false });
  if (phase.kind !== "engineFailed" && loadedOf(phase)) fx.commands.push({ type: "pause" });
  return state;
}

function dismissError(state: PlaybackState): PlaybackState {
  const { phase } = state;
  const dismissed: PlaybackState = { ...state, consecutiveFailures: 0 };
  if (phase.kind === "engineFailed") {
    return withPhase(dismissed, { kind: "paused", loaded: phase.loaded });
  }
  if (phase.kind !== "preparationFailed") return state;
  return returnFromAwaiting(dismissed, phase.awaiting) ?? withPhase(dismissed, { kind: "parked" });
}

/** 今の項目を頭へ戻す */
function restart(state: PlaybackState, fx: Effects): PlaybackState {
  const phase = loadedPhaseOf(state);
  if (!phase) return { ...state, positionSec: 0 };
  fx.commands.push({ type: "seek", audioSec: mediaStart(phase.loaded.track.media) });
  return { ...withPhase(state, leaveEnd(phase)), positionSec: 0 };
}

/** 移動・再生の操作 */
export function reduceTransport(
  state: PlaybackState,
  input: TransportInput,
  fx: Effects,
): PlaybackState {
  switch (input.type) {
    case "jump": {
      if (!findEntry(state.queue, input.entryId)) return state;
      if (input.entryId === state.queue.cursorId) {
        return isActive(state.phase) ? state : play(state, fx);
      }
      checkpoint(state, fx, "leave");
      return (
        moveTo(
          { ...state, consecutiveFailures: 0 },
          fx,
          candidatesFrom(state.queue, input.entryId, "forward"),
          0,
          { autoplay: true, direction: "forward" },
        ) ?? state
      );
    }
    case "next":
      return (
        step(state, fx, upcoming(state.queue), {
          autoplay: isActive(state.phase),
          direction: "forward",
        }) ?? state
      );
    case "previous": {
      const cursorId = state.queue.cursorId;
      if (state.positionSec > PREVIOUS_RESTART_THRESHOLD_SEC || cursorId === null) {
        return restart(state, fx);
      }
      return (
        step(state, fx, entriesBefore(state.queue, cursorId), {
          autoplay: isActive(state.phase),
          direction: "backward",
          returnTo: { entryId: cursorId, positionSec: state.positionSec },
        }) ?? restart(state, fx)
      );
    }
    case "play":
      return play(state, fx);
    case "pause":
      return pause(state, fx);
    case "toggle":
      return isActive(state.phase) ? pause(state, fx) : play(state, fx);
    case "seek": {
      if (state.queue.cursorId === null) return state;
      const positionSec = Math.max(
        0,
        Math.min(input.positionSec, durationOf(state) ?? Number.POSITIVE_INFINITY),
      );
      const phase = loadedPhaseOf(state);
      if (!phase) return { ...state, positionSec };
      fx.commands.push({
        type: "seek",
        audioSec: toAudioSec(positionSec, phase.loaded.track.media),
      });
      return { ...withPhase(state, leaveEnd(phase)), positionSec };
    }
    case "setAbPoint": {
      const phase = loadedPhaseOf(state);
      if (!phase) return state;
      const points = { ...phase.loaded.abRepeat, [input.point]: input.positionSec };
      const abRepeat =
        points.a !== null && points.b !== null && points.a > points.b
          ? { a: points.b, b: points.a }
          : points;
      return withLoaded(state, phase, { abRepeat });
    }
    case "clearAb": {
      const phase = loadedPhaseOf(state);
      return phase ? withLoaded(state, phase, { abRepeat: NO_AB }) : state;
    }
    case "retry":
      return retry(state, fx);
    case "dismissError":
      return dismissError(state);
    case "tick":
      if (state.phase.kind === "playing") checkpoint(state, fx, "interval");
      return state;
    case "flush":
      checkpoint(state, fx, input.reason);
      return state;
  }
}

/** engine からの知らせ */
export function reduceEngine(state: PlaybackState, input: EngineInput, fx: Effects): PlaybackState {
  switch (input.type) {
    case "audioPlaying": {
      const phase = loadedPhaseOf(state);
      if (!phase) return state;
      const playing: PlaybackState = {
        ...withPhase(state, { kind: "playing", loaded: phase.loaded }),
        consecutiveFailures: 0,
      };
      if (!(phase.kind === "ended" && phase.atEnd)) return playing;
      fx.commands.push({ type: "seek", audioSec: mediaStart(phase.loaded.track.media) });
      return { ...playing, positionSec: 0 };
    }
    case "audioPaused": {
      const { phase } = state;
      if (phase.kind !== "loading" && phase.kind !== "playing" && phase.kind !== "paused") {
        return state;
      }
      checkpoint(state, fx, "pause");
      return withPhase(state, { kind: "paused", loaded: phase.loaded });
    }
    case "audioReady": {
      const phase = loadedPhaseOf(state);
      return phase && !phase.loaded.engineReady
        ? withLoaded(state, phase, { engineReady: true })
        : state;
    }
    case "audioTimeChanged":
      return reduceAudioTime(state, fx, input.audioSec);
    case "audioDurationChanged": {
      const phase = loadedPhaseOf(state);
      return phase ? withLoaded(state, phase, { fileDurationSec: input.durationSec }) : state;
    }
    case "audioEnded":
      return finishTrack(state, fx, false);
    case "audioFailed":
      return reduceFailure(state, fx, input.error);
  }
}

/** 準備の結果を台帳へ写し、待っていた項目へ移る */
export function reducePreparation(
  state: PlaybackState,
  input: PreparationInput,
  fx: Effects,
): PlaybackState {
  const preparations = reducePreparations(state.preparations, input);
  if (preparations === state.preparations) return state;
  const settled = { ...state, preparations };
  if (input.type === "workChanged") return settled;
  if (input.type === "workPrepared") return resumeAwaiting(settled, fx, input.work.id);
  if (input.reason === "unavailable") return resumeAwaiting(settled, fx, input.workId);
  const { phase } = state;
  const entry = findEntry(state.queue, state.queue.cursorId);
  if (phase.kind !== "awaiting" || entry?.kind !== "track" || entry.workId !== input.workId) {
    return settled;
  }
  return withPhase(settled, {
    kind: "preparationFailed",
    awaiting: phase.awaiting,
    message: input.message,
  });
}
