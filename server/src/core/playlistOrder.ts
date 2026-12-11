// プレイリストと項目の並び・状態の規則（ADR-0053）。real と fixture が同じ規則で組んだ結果を書く。
import type { Playlist, PlaylistPatch } from "@mimimilli/shared";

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

export type ItemPlacementError = "before_not_found" | "item_not_found" | "before_is_moving";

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

/** itemIds を今の並びの順を保ったまま before の前（null は末尾）へ動かした並び */
export function moveItems(
  order: readonly string[],
  itemIds: readonly string[],
  before: string | null,
): { order: string[] } | { error: ItemPlacementError } {
  const present = new Set(order);
  if (!itemIds.every((id) => present.has(id))) return { error: "item_not_found" };
  const moving = new Set(itemIds);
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
