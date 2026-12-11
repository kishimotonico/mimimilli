import { resolveEntry } from "./entryResolution";
import { candidatesFrom } from "./moveDecision";
import type { QueueEditInput } from "./playbackIO";
import {
  checkpoint,
  moveTo,
  parkAndPrepare,
  parkAt,
  startFromCursor,
  type Effects,
} from "./playbackMove";
import { isActive, type PlaybackState, type SavedQueue } from "./playbackState";
import { resetPreparations } from "./preparationLedger";
import {
  appendEntries,
  emptyQueue,
  entryIdsAfterCursor,
  findEntry,
  insertBefore,
  insertNext,
  moveEntries,
  moveToNext,
  removeEntries,
  type EntryId,
  type Queue,
} from "./queue";

function saved(state: PlaybackState): SavedQueue | null {
  return state.queue.entries.length === 0
    ? null
    : { queue: state.queue, positionSec: state.positionSec };
}

/** 外から渡された列の現在位置を、列の中の項目（空なら null）に正す */
function normalizedQueue(queue: Queue): Queue {
  if (queue.entries.length === 0) return emptyQueue(queue.repeat);
  if (findEntry(queue, queue.cursorId)) return queue;
  return { ...queue, cursorId: queue.entries[0]!.id };
}

function removeAndFollow(
  state: PlaybackState,
  fx: Effects,
  entryIds: readonly EntryId[],
): PlaybackState {
  const result = removeEntries(state.queue, entryIds, state.queue.repeat === "queue");
  if (result.cursor === "kept") {
    if (result.queue === state.queue) return state;
    return { ...state, queue: result.queue };
  }
  checkpoint(state, fx, "leave");
  if (result.cursor === "emptied") return parkAt(state, fx, result.queue, 0);
  const pruned = { ...state, queue: result.queue, consecutiveFailures: 0 };
  if (result.cursor === "fellBack") return parkAt(pruned, fx, result.queue, 0);
  return (
    moveTo(pruned, fx, candidatesFrom(result.queue, result.queue.cursorId!, "forward"), 0, {
      autoplay: isActive(state.phase),
      direction: "forward",
    }) ?? parkAt(pruned, fx, result.queue, 0)
  );
}

/** キューの列・現在位置・リピートを変える入力 */
export function reduceQueueEdit(
  state: PlaybackState,
  input: QueueEditInput,
  fx: Effects,
): PlaybackState {
  switch (input.type) {
    case "replace": {
      if (!input.entries.some((entry) => entry.id === input.cursorId)) return state;
      checkpoint(state, fx, "leave");
      const replaced: PlaybackState = {
        ...state,
        queue: { entries: input.entries, cursorId: input.cursorId, repeat: state.queue.repeat },
        preparations: resetPreparations(state.preparations),
        previousQueue: saved(state) ?? state.previousQueue,
        nextInsertAnchor: null,
        consecutiveFailures: 0,
        positionSec: input.positionSec,
      };
      return startFromCursor(replaced, fx, true);
    }
    case "restore": {
      const queue = normalizedQueue(input.queue);
      return parkAndPrepare(
        { ...state, preparations: resetPreparations(state.preparations) },
        fx,
        queue,
        queue.cursorId === input.queue.cursorId ? input.positionSec : 0,
      );
    }
    case "restorePrevious": {
      const previous = state.previousQueue;
      if (!previous) return state;
      checkpoint(state, fx, "leave");
      return parkAndPrepare(
        {
          ...state,
          previousQueue: saved(state),
          preparations: resetPreparations(state.preparations),
          nextInsertAnchor: null,
        },
        fx,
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
          : {
              queue:
                input.at === "end"
                  ? appendEntries(state.queue, input.entries)
                  : insertBefore(state.queue, input.entries, input.at.before),
              anchor: state.nextInsertAnchor,
            };
      const next = { ...state, queue: inserted.queue, nextInsertAnchor: inserted.anchor };
      return wasEmpty ? parkAndPrepare(next, fx, inserted.queue, 0) : next;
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
      return removeAndFollow(state, fx, input.entryIds);
    case "removeAfterCursor":
      return removeAndFollow(state, fx, entryIdsAfterCursor(state.queue));
    case "removeUnplayable":
      return removeAndFollow(
        state,
        fx,
        state.queue.entries
          .filter((entry) => resolveEntry(entry, state.preparations.works).kind === "unplayable")
          .map((entry) => entry.id),
      );
    case "stop": {
      if (state.queue.entries.length === 0) return state;
      checkpoint(state, fx, "stop");
      return parkAt(
        {
          ...state,
          previousQueue: saved(state),
          preparations: resetPreparations(state.preparations),
        },
        fx,
        emptyQueue(state.queue.repeat),
        0,
      );
    }
    case "forgetPrevious":
      return state.previousQueue ? { ...state, previousQueue: null } : state;
    case "setRepeat":
      return input.repeat === state.queue.repeat
        ? state
        : { ...state, queue: { ...state.queue, repeat: input.repeat } };
  }
}
