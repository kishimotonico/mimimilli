import type { Work } from "@mimimilli/shared";
import { resolveEntry } from "./entryResolution";
import type { PlaybackState } from "./playbackState";
import type { Preparations, UnavailableCause } from "./preparationLedger";
import type { EntryId, QueueEntry, TrackQueueEntry } from "./queue";

export type UnplayableReason = UnavailableCause | "missingTrack";

export interface TrackFacts {
  title: string;
  /** 構成の中の番号 */
  number: number;
  durationSec: number | null;
}

/** 準備の結果から分かる、行ごとの再生できるか */
export interface EntryPlayability {
  /** 再生できないと分かっていればその理由 */
  unplayable: UnplayableReason | null;
  /** 準備済みの作品から引いたトラックの事実。準備前は null */
  track: TrackFacts | null;
}

/** キューの一覧が読む状態。位置の更新では変わらない */
export interface PlayerQueueState {
  entries: readonly QueueEntry[];
  cursorId: EntryId | null;
  /** 作品のトラックの行だけを持つ */
  playability: ReadonlyMap<EntryId, EntryPlayability>;
  canRestorePrevious: boolean;
}

export const PLAYER_QUEUE_INITIAL: PlayerQueueState = {
  entries: [],
  cursorId: null,
  playability: new Map(),
  canRestorePrevious: false,
};

export function trackFactsIn(work: Pick<Work, "variants">, trackId: string): TrackFacts | null {
  for (const variant of work.variants) {
    const index = variant.tracks.findIndex((track) => track.id === trackId);
    if (index < 0) continue;
    const track = variant.tracks[index]!;
    return { title: track.title, number: index + 1, durationSec: track.durationSec };
  }
  return null;
}

export function entryPlayability(
  entry: TrackQueueEntry,
  preparations: Preparations,
): EntryPlayability {
  const preparation = preparations[entry.workId];
  const unplayable: UnplayableReason | null =
    resolveEntry(entry, preparations).kind !== "unplayable"
      ? null
      : preparation?.status === "unavailable"
        ? preparation.cause
        : "missingTrack";
  const track =
    preparation?.status === "ready" ? trackFactsIn(preparation.work, entry.trackId) : null;
  return { unplayable, track };
}

let lastRows: {
  entries: readonly QueueEntry[];
  preparations: Preparations;
  playability: ReadonlyMap<EntryId, EntryPlayability>;
} | null = null;

/** 列か準備の結果が変わったときだけ作り直す */
function playabilityOf(
  entries: readonly QueueEntry[],
  preparations: Preparations,
): ReadonlyMap<EntryId, EntryPlayability> {
  if (lastRows?.entries === entries && lastRows.preparations === preparations) {
    return lastRows.playability;
  }
  const playability = new Map<EntryId, EntryPlayability>();
  for (const entry of entries) {
    if (entry.kind === "track") playability.set(entry.id, entryPlayability(entry, preparations));
  }
  lastRows = { entries, preparations, playability };
  return playability;
}

/** 前回と同じ意味なら previous をそのまま返す */
export function projectPlayerQueue(
  state: PlaybackState,
  previous: PlayerQueueState,
): PlayerQueueState {
  const next: PlayerQueueState = {
    entries: state.queue.entries,
    cursorId: state.queue.cursorId,
    playability: playabilityOf(state.queue.entries, state.preparations.works),
    canRestorePrevious: state.previousQueue !== null,
  };
  const keys = Object.keys(next) as (keyof PlayerQueueState)[];
  return keys.every((key) => Object.is(next[key], previous[key])) ? previous : next;
}
