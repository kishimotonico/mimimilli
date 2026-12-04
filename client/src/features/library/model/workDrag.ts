// 作品をサイドバーの行へドラッグして、お気に入りにする・タグを付ける（ADR-0045）。

import { isBookmarkedOnly, singleTagOf, type Condition } from "@mimimilli/shared";

export const WORK_DRAG_TYPE = "work";

export type WorkDragData = {
  type: typeof WORK_DRAG_TYPE;
  ids: readonly string[];
};

export function workDragData(ids: readonly string[]): WorkDragData {
  return { type: WORK_DRAG_TYPE, ids };
}

/** 作品のドラッグなら運んでいる作品ID、ほかのドラッグなら null */
export function workDragIds(data: Record<string | symbol, unknown>): readonly string[] | null {
  return data.type === WORK_DRAG_TYPE && Array.isArray(data.ids)
    ? (data.ids as readonly string[])
    : null;
}

/** 作品を落としたときに付けるもの */
export type WorkDropAction = { kind: "bookmark" } | { kind: "tag"; tag: string };

/** 条件が「お気に入り」だけならお気に入り、タグ1つの付与だけならそのタグ。それ以外はドロップ先にしない */
export function workDropActionOf(condition: Condition): WorkDropAction | null {
  if (isBookmarkedOnly(condition)) return { kind: "bookmark" };
  const tag = singleTagOf(condition);
  return tag === null ? null : { kind: "tag", tag };
}

/** 掴んだ作品が選択の中なら選択全体、外ならその1件 */
export function draggedWorkIds(selectedIds: ReadonlySet<string>, grabbedId: string): string[] {
  return selectedIds.has(grabbedId) ? [...selectedIds] : [grabbedId];
}
