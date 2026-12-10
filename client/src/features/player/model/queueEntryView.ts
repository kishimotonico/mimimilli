import type { Work } from "@mimimilli/shared";
import {
  resolveEntry,
  type Preparations,
  type UnavailableCause,
} from "../../../entities/player/model/entryResolution";
import type { QueueEntry } from "../../../entities/player/model/queue";

/** 一覧の表示に使う作品の事実。詳細キャッシュに無ければ再生準備の結果を使う */
export type QueueWorkFacts = Pick<Work, "id" | "variants"> & Partial<Pick<Work, "title" | "cover">>;

export type UnplayableReason = UnavailableCause | "missingTrack";

export interface QueueEntryView {
  title: string;
  /** 作品の中の番号。作品の事実が手元に無ければ null */
  number: number | null;
  durationSec: number | null;
  unplayable: UnplayableReason | null;
}

export function workFactsOf(
  workId: string,
  cached: ReadonlyMap<string, Work>,
  preparations: Preparations,
): QueueWorkFacts | null {
  const work = cached.get(workId);
  if (work) return work;
  const preparation = preparations[workId];
  return preparation?.status === "ready" ? preparation.work : null;
}

export function queueEntryView(
  entry: QueueEntry,
  facts: QueueWorkFacts | null,
  preparations: Preparations,
): QueueEntryView {
  if (entry.kind === "file") {
    return { title: entry.label.title, number: null, durationSec: null, unplayable: null };
  }
  const resolution = resolveEntry(entry, preparations);
  const preparation = preparations[entry.workId];
  const unplayable: UnplayableReason | null =
    resolution.kind !== "unplayable"
      ? null
      : preparation?.status === "unavailable"
        ? preparation.cause
        : "missingTrack";
  for (const variant of facts?.variants ?? []) {
    const index = variant.tracks.findIndex((track) => track.id === entry.trackId);
    if (index < 0) continue;
    const track = variant.tracks[index]!;
    return { title: track.title, number: index + 1, durationSec: track.durationSec, unplayable };
  }
  return { title: entry.label.title, number: null, durationSec: null, unplayable };
}

export const UNPLAYABLE_TEXT: Record<UnplayableReason, string> = {
  notFound: "登録解除された作品",
  missing: "作品のファイルが見つかりません",
  error: "作品のメタデータを読み込めません",
  missingTrack: "作品にこのトラックがありません",
};

/** 現在より後ろの、再生できる行の数と長さ。長さは全部分かるときだけ */
export function remainingSummary(views: readonly QueueEntryView[]): {
  count: number;
  durationSec: number | null;
} {
  let durationSec: number | null = 0;
  for (const view of views) {
    durationSec =
      durationSec === null || view.durationSec === null ? null : durationSec + view.durationSec;
  }
  return { count: views.length, durationSec };
}
