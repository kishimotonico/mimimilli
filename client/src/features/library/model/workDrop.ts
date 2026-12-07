// 作品をサイドバーの行へドロップして、お気に入りにする・タグを付ける（ADR-0045）。

import type { LibraryQuery } from "@mimimilli/shared";
import { folderShape, isFavoriteOnly } from "../../../entities/library/folderShape";

/** 作品を落としたときに付けるもの */
export type WorkDropAction = { kind: "bookmark" } | { kind: "tag"; tag: string };

/** 条件が「お気に入り」だけならお気に入り、タグ1つの付与だけならそのタグ。それ以外はドロップ先にしない */
export function workDropActionOf(query: LibraryQuery): WorkDropAction | null {
  const shape = folderShape(query);
  if (isFavoriteOnly(shape)) return { kind: "bookmark" };
  return shape.kind === "tag" ? { kind: "tag", tag: shape.tag } : null;
}
