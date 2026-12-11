import { prefetchTarget, upcoming } from "./moveDecision";
import type { PlaybackCommand, PlaybackEvent, PlaybackInput } from "./playbackIO";
import { prepare, type Effects } from "./playbackMove";
import { awaitingOf, loadedOf, type PlaybackState } from "./playbackState";
import { reduceEngine, reducePreparation, reduceTransport } from "./playbackTransport";
import { prunePreparations } from "./preparationLedger";
import { reduceQueueEdit } from "./queueEditing";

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
  const workId = prefetchTarget(upcoming(state.queue), state.preparations.works);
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
