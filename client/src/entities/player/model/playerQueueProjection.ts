import type { Preparations } from "./entryResolution";
import type { PlaybackState } from "./playbackMachine";
import type { EntryId, QueueEntry } from "./queue";

/** キューの一覧が読む状態。位置の更新では変わらない */
export interface PlayerQueueState {
  entries: readonly QueueEntry[];
  cursorId: EntryId | null;
  preparations: Preparations;
  canRestorePrevious: boolean;
}

export const PLAYER_QUEUE_INITIAL: PlayerQueueState = {
  entries: [],
  cursorId: null,
  preparations: {},
  canRestorePrevious: false,
};

/** 前回と同じ意味なら previous をそのまま返す */
export function projectPlayerQueue(
  state: PlaybackState,
  previous: PlayerQueueState,
): PlayerQueueState {
  const next: PlayerQueueState = {
    entries: state.queue.entries,
    cursorId: state.queue.cursorId,
    preparations: state.preparations,
    canRestorePrevious: state.previousQueue !== null,
  };
  const keys = Object.keys(next) as (keyof PlayerQueueState)[];
  return keys.every((key) => Object.is(next[key], previous[key])) ? previous : next;
}
