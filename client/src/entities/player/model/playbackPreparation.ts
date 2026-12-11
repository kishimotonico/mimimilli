import type { PreparationInput } from "./preparationLedger";
import { reducePreparations } from "./preparationLedger";
import { resumeAwaiting, withPhase, type Effects } from "./playbackMove";
import type { PlaybackState } from "./playbackState";
import { findEntry } from "./queue";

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
