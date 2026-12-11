import type { UnplayableReason } from "../../../entities/player/model/playerQueueProjection";
import type { QueueEntry } from "../../../entities/player/model/queue";
import type { CachedTitles } from "./useCachedTitles";

export interface QueueEntryView {
  title: string;
  /** 作品の中の番号。ファイルは null */
  number: number | null;
  durationSec: number | null;
  unplayable: UnplayableReason | null;
}

/**
 * 番号は項目の控えから。長さは準備の結果があればそれ、無ければ控え。
 * 題は詳細キャッシュにあればそちら、無ければ控え
 */
export function queueEntryView(
  entry: QueueEntry,
  cached: CachedTitles | null,
  row: { unplayable: UnplayableReason | null; preparedDurationSec: number | null },
): QueueEntryView {
  if (entry.kind === "file") {
    return { title: entry.label.title, number: null, durationSec: null, unplayable: null };
  }
  return {
    title: cached?.tracks.get(entry.trackId) ?? entry.label.title,
    number: entry.label.number,
    durationSec: row.preparedDurationSec ?? entry.label.durationSec,
    unplayable: row.unplayable,
  };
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
