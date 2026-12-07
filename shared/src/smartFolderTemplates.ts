// スマートフォルダーの既定テンプレート（ADR-0040）。初期データと「既定から追加」の元
import { defaultGroupSort, type GroupBy } from "./groupFilter.ts";
import type { SortId } from "./library.ts";
import { EMPTY_QUERY, type LibraryQuery } from "./libraryQuery.ts";
import {
  ALL_SMART_FOLDER_ID,
  ALL_SMART_FOLDER_NAME,
  type SmartFolderWrite,
} from "./smartFolder.ts";

export type SmartFolderTemplate = SmartFolderWrite & {
  id: string;
  /** 初回起動時に投入する */
  seeded: boolean;
};

const sortOf = (id: SortId, fixed = false) => ({ id, fixed });

const plain = (
  id: string,
  name: string,
  query: LibraryQuery,
  sort: SmartFolderWrite["sort"],
): SmartFolderTemplate => ({
  id,
  name,
  query,
  sort,
  groupBy: null,
  groupSort: null,
  seeded: true,
});

const grouped = (
  id: string,
  name: string,
  groupBy: GroupBy,
  options: { seeded?: boolean; sort?: SortId } = {},
): SmartFolderTemplate => ({
  id,
  name,
  query: EMPTY_QUERY,
  sort: options.sort === undefined ? null : sortOf(options.sort),
  groupBy,
  groupSort: defaultGroupSort(groupBy),
  seeded: options.seeded ?? true,
});

export const SMART_FOLDER_TEMPLATES: readonly SmartFolderTemplate[] = [
  plain(ALL_SMART_FOLDER_ID, ALL_SMART_FOLDER_NAME, EMPTY_QUERY, null),
  plain("random", "ランダム", EMPTY_QUERY, sortOf("random", true)),
  plain(
    "recent",
    "最近再生",
    { ...EMPTY_QUERY, lastPlayed: { kind: "exists" } },
    sortOf("last-played"),
  ),
  plain(
    "added",
    "最近追加",
    { ...EMPTY_QUERY, added: { kind: "within", days: 30 } },
    sortOf("added-desc"),
  ),
  plain("fav", "お気に入り", { ...EMPTY_QUERY, bookmarked: true }, null),
  plain("error", "エラー", { ...EMPTY_QUERY, error: true }, null),
  grouped("by-cv", "CV別", { kind: "prefix", prefix: "cv" }),
  grouped("by-circle", "サークル別", { kind: "prefix", prefix: "サークル" }),
  grouped("by-category", "カテゴリ別", { kind: "prefix", prefix: "カテゴリ" }),
  grouped("by-tag", "タグ別", { kind: "tag" }),
  grouped("by-year", "追加年別", { kind: "addedYear" }),
  grouped(
    "by-series",
    "シリーズ別",
    { kind: "prefix", prefix: "シリーズ" },
    { seeded: false, sort: "title-asc" },
  ),
  grouped("by-rating", "レーティング別", { kind: "prefix", prefix: "rating" }, { seeded: false }),
];

export function findSmartFolderTemplate(id: string): SmartFolderTemplate | undefined {
  return SMART_FOLDER_TEMPLATES.find((template) => template.id === id);
}
