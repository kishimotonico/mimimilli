// プレイリストの項目の表示と再生の列（ADR-0053「GET /playlists/:id」「再生とキューとの関係」）。React に依存しない。

import type { PlaylistItemState, PlaylistItemView } from "@mimimilli/shared";
import type { QueueItem } from "../../player/model/queueRequest";

/** たどれない項目の理由。キューのパネルと同じ文言（作品が登録解除されたときだけ、キューの項目と事情が違う） */
const REASON: Record<Exclude<PlaylistItemState, "ok">, string> = {
  work_missing: "作品のファイルが見つかりません",
  work_error: "作品のメタデータを読み込めません",
  track_missing: "作品にこのトラックがありません",
  no_tracks: "再生できるトラックがありません",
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

/** 行の題。作品をたどれない項目は「不明な作品」 */
export function itemTitle(item: PlaylistItemView): string {
  if (item.work === null) return UNKNOWN_WORK_TITLE;
  if (item.ref.kind === "track" && item.track !== null && item.state === "ok") {
    return item.track.title;
  }
  return item.work.title;
}

/** 再生できない（灰色の）項目 */
export const unplayableItems = (items: readonly PlaylistItemView[]): PlaylistItemView[] =>
  items.filter((item) => !isPlayableItem(item));

/**
 * ids の項目を、今の並びの順を保ったまま before の前（null は末尾）へ動かした列。
 * before が無い・動かす項目の中にあるときは並びを変えない
 */
export function moveItems<T extends { id: string }>(
  items: readonly T[],
  ids: ReadonlySet<string>,
  before: string | null,
): T[] {
  const moved = items.filter((item) => ids.has(item.id));
  const rest = items.filter((item) => !ids.has(item.id));
  const at = before === null ? rest.length : rest.findIndex((item) => item.id === before);
  if (at < 0) return [...items];
  return [...rest.slice(0, at), ...moved, ...rest.slice(at)];
}

export interface ItemMovePlan {
  /** items/move へ送る before。末尾は null */
  before: string | null;
  next: PlaylistItemView[];
}

/**
 * 行の間の位置 slot（0 から items.length。slot の項目の前）へ ids を落とす計画。
 * 並びが変わらないときは null
 */
export function planItemMove(
  items: readonly PlaylistItemView[],
  ids: ReadonlySet<string>,
  slot: number,
): ItemMovePlan | null {
  const before = items.slice(slot).find((item) => !ids.has(item.id))?.id ?? null;
  const next = moveItems(items, ids, before);
  return next.every((item, index) => item.id === items[index]?.id) ? null : { before, next };
}

/** 項目を外したあとに選ぶ行。外した最後の行より後ろの残った行、無ければ手前の残った行、無ければ null */
export function nextItemAfterRemoval(
  order: readonly string[],
  removedIds: ReadonlySet<string>,
): string | null {
  let last = -1;
  order.forEach((id, index) => {
    if (removedIds.has(id)) last = index;
  });
  if (last < 0) return null;
  const after = order.slice(last + 1).find((id) => !removedIds.has(id));
  if (after !== undefined) return after;
  const before = order.slice(0, last).filter((id) => !removedIds.has(id));
  return before[before.length - 1] ?? null;
}

/**
 * 項目を混ぜた列（Fisher–Yates）。混ぜる単位は項目で、作品まるごとの項目の中のトラックの順は
 * 展開で決まるので崩れない。random は [0, 1) を返す
 */
export function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.min(i, Math.floor(random() * (i + 1)));
    [result[i], result[j]] = [result[j]!, result[i]!];
  }
  return result;
}
