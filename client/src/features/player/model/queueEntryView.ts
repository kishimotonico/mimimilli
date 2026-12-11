import type { Work } from "@mimimilli/shared";
import {
  trackFactsIn,
  type EntryPlayability,
  type UnplayableReason,
} from "../../../entities/player/model/playerQueueProjection";
import type { QueueEntry } from "../../../entities/player/model/queue";

export interface QueueEntryView {
  title: string;
  /** 作品の中の番号。作品の事実が手元に無ければ null */
  number: number | null;
  durationSec: number | null;
  unplayable: UnplayableReason | null;
}

/** 題・番号・長さは詳細キャッシュを先に、無ければ準備の結果を、どちらも無ければ label を使う */
export function queueEntryView(
  entry: QueueEntry,
  cached: Pick<Work, "variants"> | null,
  playability: EntryPlayability | null,
): QueueEntryView {
  if (entry.kind === "file") {
    return { title: entry.label.title, number: null, durationSec: null, unplayable: null };
  }
  const unplayable = playability?.unplayable ?? null;
  const facts = cached ? trackFactsIn(cached, entry.trackId) : (playability?.track ?? null);
  return facts
    ? { title: facts.title, number: facts.number, durationSec: facts.durationSec, unplayable }
    : { title: entry.label.title, number: null, durationSec: null, unplayable };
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
