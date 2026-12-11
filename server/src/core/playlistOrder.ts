// プレイリストと項目の並び・状態の規則（ADR-0053）。real と fixture が同じ規則で組んだ結果を書く。
import type { ItemRef, Playlist, PlaylistPatch } from "@mimimilli/shared";

/** 入れる位置。省けば末尾。渡した位置が埋まっていれば、その位置以降を1つずつ後ろへ送る（shift） */
export function playlistInsertion(
  positions: readonly number[],
  position?: number,
): { at: number; shift: boolean } {
  if (position === undefined) {
    return { at: positions.reduce((max, p) => Math.max(max, p + 1), 0), shift: false };
  }
  return { at: position, shift: positions.includes(position) };
}

/** ids を新しい position の順とした割り当て。今の集合と過不足があれば null */
export function playlistReorder(
  existing: readonly string[],
  ids: readonly string[],
): Map<string, number> | null {
  const present = new Set(existing);
  if (ids.length !== present.size || !ids.every((id) => present.has(id))) return null;
  return new Map(ids.map((id, position) => [id, position]));
}

/** 変更を重ねたあとのピン留めと非表示。非表示にするとピン留めは外れる。非表示のものはピン留めできない */
export function playlistFlags(
  current: Pick<Playlist, "pinned" | "hidden">,
  patch: PlaylistPatch,
): Pick<Playlist, "pinned" | "hidden"> | { error: "pinned_hidden" } {
  const hidden = patch.hidden ?? current.hidden;
  if (patch.pinned === true && hidden) return { error: "pinned_hidden" };
  return { hidden, pinned: hidden ? false : (patch.pinned ?? current.pinned) };
}

/** 参照のうち catalog にあるものと、弾いた数。found は refs と同じ順 */
export function keepFoundRefs(
  refs: readonly ItemRef[],
  found: readonly boolean[],
): { refs: ItemRef[]; skippedCount: number } {
  const kept = refs.filter((_, i) => found[i]);
  return { refs: kept, skippedCount: refs.length - kept.length };
}

export type ItemPlacementError = "before_not_found" | "before_is_moving" | "item_exists";

/** 新しい項目 ID を before の前（null は末尾）へ入れた並び */
export function insertItems(
  order: readonly string[],
  newIds: readonly string[],
  before: string | null,
): { order: string[] } | { error: ItemPlacementError } {
  const at = before === null ? order.length : order.indexOf(before);
  if (at === -1) return { error: "before_not_found" };
  return { order: [...order.slice(0, at), ...newIds, ...order.slice(at)] };
}

/**
 * 外した項目を before の前（null は末尾）へ戻した並び。before は今ある項目を指し、同じ before の項目は渡した順に並ぶ。
 * 戻す項目 ID がほかの項目と重なる判定は呼び出し側が持つ（項目 ID はプレイリストをまたいで一意）
 */
export function restoreItems(
  order: readonly string[],
  restoring: ReadonlyArray<{ id: string; before: string | null }>,
): { order: string[] } | { error: ItemPlacementError } {
  const present = new Set(order);
  const groups = new Map<string | null, string[]>();
  for (const { id, before } of restoring) {
    if (present.has(id)) return { error: "item_exists" };
    if (before !== null && !present.has(before)) return { error: "before_not_found" };
    const group = groups.get(before);
    if (group) group.push(id);
    else groups.set(before, [id]);
  }
  return {
    order: [...order.flatMap((id) => [...(groups.get(id) ?? []), id]), ...(groups.get(null) ?? [])],
  };
}

/** itemIds を今の並びの順を保ったまま before の前（null は末尾）へ動かした並び。無い項目 ID は飛ばす */
export function moveItems(
  order: readonly string[],
  itemIds: readonly string[],
  before: string | null,
): { order: string[] } | { error: ItemPlacementError } {
  const present = new Set(order);
  const moving = new Set(itemIds.filter((id) => present.has(id)));
  if (before !== null) {
    if (!present.has(before)) return { error: "before_not_found" };
    if (moving.has(before)) return { error: "before_is_moving" };
  }
  return insertItems(
    order.filter((id) => !moving.has(id)),
    order.filter((id) => moving.has(id)),
    before,
  );
}

/** 外したあとの並びと、外した項目それぞれの、残った項目のうち次にあったもの。無い項目 ID は飛ばす */
export function removeItems(
  order: readonly string[],
  itemIds: readonly string[],
): { order: string[]; removed: Array<{ id: string; before: string | null }> } {
  const removing = new Set(itemIds);
  const removed: Array<{ id: string; before: string | null }> = [];
  const next: string[] = [];
  let pending: string[] = [];
  for (const id of order) {
    if (removing.has(id)) {
      pending.push(id);
      continue;
    }
    for (const gone of pending) removed.push({ id: gone, before: id });
    pending = [];
    next.push(id);
  }
  for (const gone of pending) removed.push({ id: gone, before: null });
  return { order: next, removed };
}
