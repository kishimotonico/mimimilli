// プレイリストの項目の表示と再生の列（ADR-0053「GET /playlists/:id」「再生とキューとの関係」）。React に依存しない。

import type { PlaylistItemState, PlaylistItemView } from "@mimimilli/shared";
import type { QueueItem } from "../../player/model/queueRequest";

/** たどれない項目の理由。キューのパネルと同じ文言（作品が登録解除されたときだけ、キューの項目と事情が違う） */
const REASON: Record<Exclude<PlaylistItemState, "ok">, string> = {
  work_missing: "作品のファイルが見つかりません",
  work_error: "作品のメタデータを読み込めません",
  track_missing: "作品にこのトラックがありません",
  unknown_work: "作品が見つかりません",
};

export const UNKNOWN_WORK_TITLE = "不明な作品";

/** 灰色の行の2行目。再生できる項目は null */
export function itemReason(item: Pick<PlaylistItemView, "state">): string | null {
  return item.state === "ok" ? null : REASON[item.state];
}

export const isPlayableItem = (item: Pick<PlaylistItemView, "state">) => item.state === "ok";

/** 再生できる項目。灰色の項目は列を作る時点で除く */
export function playableItems(items: readonly PlaylistItemView[]): PlaylistItemView[] {
  return items.filter(isPlayableItem);
}

/** 項目の列を、キューへ入れる項目の列にする */
export function toQueueItems(items: readonly PlaylistItemView[]): QueueItem[] {
  return items.map(({ ref }) =>
    ref.kind === "work"
      ? { kind: "work", workId: ref.workId }
      : { kind: "track", workId: ref.workId, trackId: ref.trackId },
  );
}

/**
 * 「N 項目 · 時間」の時間。再生できる項目の長さの合計で、長さの分からない項目が1つでもあれば null。
 * 再生できる項目が無いときも null
 */
export function totalDurationSec(items: readonly PlaylistItemView[]): number | null {
  const playable = playableItems(items);
  if (playable.length === 0) return null;
  let total = 0;
  for (const item of playable) {
    if (item.durationSec === null) return null;
    total += item.durationSec;
  }
  return total;
}

/** 鳴っている項目。作品まるごとで入った項目か（whole）、トラック単独かを区別する */
export interface NowPlayingRef {
  workId: string;
  trackId: string;
  whole: boolean;
}

/** いま鳴っている印を付ける行か。出どころは見ず、現在のキューの項目と参照が合うかだけで決める */
export function isNowPlayingItem(
  item: Pick<PlaylistItemView, "ref" | "state">,
  now: NowPlayingRef | null,
): boolean {
  if (now === null || item.state !== "ok" || item.ref.workId !== now.workId) return false;
  return item.ref.kind === "work" ? now.whole : item.ref.trackId === now.trackId;
}
