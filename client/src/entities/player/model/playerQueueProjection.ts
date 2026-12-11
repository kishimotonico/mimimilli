import { resolveEntry } from "./entryResolution";
import type { PlaybackState } from "./playbackState";
import type { Preparations, UnavailableCause } from "./preparationLedger";
import type { EntryId, QueueEntry } from "./queue";

export type UnplayableReason = UnavailableCause | "missingTrack";

/** キューの一覧が読む状態。位置の更新では変わらない */
export interface PlayerQueueState {
  entries: readonly QueueEntry[];
  cursorId: EntryId | null;
  /** 準備の結果から再生できないと分かった行と、その理由 */
  unplayable: ReadonlyMap<EntryId, UnplayableReason>;
  canRestorePrevious: boolean;
}

export const PLAYER_QUEUE_INITIAL: PlayerQueueState = {
  entries: [],
  cursorId: null,
  unplayable: new Map(),
  canRestorePrevious: false,
};

export function unplayableReason(
  entry: QueueEntry,
  preparations: Preparations,
): UnplayableReason | null {
  if (entry.kind !== "track" || resolveEntry(entry, preparations).kind !== "unplayable") {
    return null;
  }
  const preparation = preparations[entry.workId];
  return preparation?.status === "unavailable" ? preparation.cause : "missingTrack";
}

function unplayableOf(
  entries: readonly QueueEntry[],
  preparations: Preparations,
): ReadonlyMap<EntryId, UnplayableReason> {
  const unplayable = new Map<EntryId, UnplayableReason>();
  for (const entry of entries) {
    const reason = unplayableReason(entry, preparations);
    if (reason !== null) unplayable.set(entry.id, reason);
  }
  return unplayable;
}

export type PlayerQueueProjection = (
  state: PlaybackState,
  previous: PlayerQueueState,
) => PlayerQueueState;

function sameReasons(
  a: ReadonlyMap<EntryId, UnplayableReason>,
  b: ReadonlyMap<EntryId, UnplayableReason>,
): boolean {
  if (a.size !== b.size) return false;
  for (const [id, reason] of a) if (b.get(id) !== reason) return false;
  return true;
}

/**
 * 写し手を作る。前回と同じ意味なら previous をそのまま返す。
 * 再生できない行は、列か準備の結果が変わったときだけ数え直し、中身が同じなら前の Map を使う
 */
export function createPlayerQueueProjection(): PlayerQueueProjection {
  let last: {
    entries: readonly QueueEntry[];
    preparations: Preparations;
    unplayable: ReadonlyMap<EntryId, UnplayableReason>;
  } | null = null;
  return (state, previous) => {
    const { entries } = state.queue;
    const preparations = state.preparations.works;
    if (last?.entries !== entries || last.preparations !== preparations) {
      const computed = unplayableOf(entries, preparations);
      const unplayable = sameReasons(computed, previous.unplayable)
        ? previous.unplayable
        : computed;
      last = { entries, preparations, unplayable };
    }
    const next: PlayerQueueState = {
      entries,
      cursorId: state.queue.cursorId,
      unplayable: last.unplayable,
      canRestorePrevious: state.previousQueue !== null,
    };
    const keys = Object.keys(next) as (keyof PlayerQueueState)[];
    return keys.every((key) => Object.is(next[key], previous[key])) ? previous : next;
  };
}
