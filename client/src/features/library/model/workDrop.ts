// 作品をサイドバーの行へドロップして、お気に入りにする・タグを付ける（ADR-0045）。

import { isBookmarkedOnly, singleTagOf, type Condition } from "@mimimilli/shared";

/** 作品を落としたときに付けるもの */
export type WorkDropAction = { kind: "bookmark" } | { kind: "tag"; tag: string };

/** 条件が「お気に入り」だけならお気に入り、タグ1つの付与だけならそのタグ。それ以外はドロップ先にしない */
export function workDropActionOf(condition: Condition): WorkDropAction | null {
  if (isBookmarkedOnly(condition)) return { kind: "bookmark" };
  const tag = singleTagOf(condition);
  return tag === null ? null : { kind: "tag", tag };
}
