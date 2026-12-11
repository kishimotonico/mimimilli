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
  /** 控えに長さが無く、準備の結果から長さが分かった行 */
  preparedDurations: ReadonlyMap<EntryId, number>;
  canRestorePrevious: boolean;
}

export const PLAYER_QUEUE_INITIAL: PlayerQueueState = {
  entries: [],
  cursorId: null,
  unplayable: new Map(),
  preparedDurations: new Map(),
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

function rowFactsOf(entries: readonly QueueEntry[], preparations: Preparations) {
  const unplayable = new Map<EntryId, UnplayableReason>();
  const preparedDurations = new Map<EntryId, number>();
  for (const entry of entries) {
    if (entry.kind !== "track") continue;
    const resolution = resolveEntry(entry, preparations);
    if (resolution.kind === "unplayable") {
      unplayable.set(entry.id, unplayableReason(entry, preparations) ?? "missingTrack");
    } else if (
      resolution.kind === "ready" &&
      entry.label.durationSec === null &&
      resolution.track.media.durationSec !== null
    ) {
      preparedDurations.set(entry.id, resolution.track.media.durationSec);
    }
  }
  return { unplayable, preparedDurations };
}

export type PlayerQueueProjection = (
  state: PlaybackState,
  previous: PlayerQueueState,
) => PlayerQueueState;

function sameMap<V>(a: ReadonlyMap<EntryId, V>, b: ReadonlyMap<EntryId, V>): boolean {
  if (a.size !== b.size) return false;
  for (const [id, value] of a) if (b.get(id) !== value) return false;
  return true;
}

/**
 * 写し手を作る。前回と同じ意味なら previous をそのまま返す。
 * 行ごとの事実は、列か準備の結果が変わったときだけ数え直し、中身が同じなら前の Map を使う
 */
export function createPlayerQueueProjection(): PlayerQueueProjection {
  let last: {
    entries: readonly QueueEntry[];
    preparations: Preparations;
    unplayable: ReadonlyMap<EntryId, UnplayableReason>;
    preparedDurations: ReadonlyMap<EntryId, number>;
  } | null = null;
  return (state, previous) => {
    const { entries } = state.queue;
    const preparations = state.preparations.works;
    if (last?.entries !== entries || last.preparations !== preparations) {
      const computed = rowFactsOf(entries, preparations);
      last = {
        entries,
        preparations,
        unplayable: sameMap(computed.unplayable, previous.unplayable)
          ? previous.unplayable
          : computed.unplayable,
        preparedDurations: sameMap(computed.preparedDurations, previous.preparedDurations)
          ? previous.preparedDurations
          : computed.preparedDurations,
      };
    }
    const next: PlayerQueueState = {
      entries,
      cursorId: state.queue.cursorId,
      unplayable: last.unplayable,
      preparedDurations: last.preparedDurations,
      canRestorePrevious: state.previousQueue !== null,
    };
    const keys = Object.keys(next) as (keyof PlayerQueueState)[];
    return keys.every((key) => Object.is(next[key], previous[key])) ? previous : next;
  };
}
