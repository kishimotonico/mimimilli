// 検索条件を、画面に並べるチップの列にする。文言は QUERY_FIELD_UI の chipText（572.6）。
// 欄ごとに、キーワードは語ごと、タグは項ごと、ほかは欄の値1つ、extra は全体で1つ。
import { tryNormalizeQuery, type LibraryQuery, type QueryField } from "@mimimilli/shared";
import { QUERY_FIELD_UI } from "./queryFields";

export type QueryChip =
  | { field: "keyword"; index: number; text: string }
  | { field: "tags"; side: "all" | "none"; index: number; text: string }
  | { field: Exclude<QueryField, "keyword" | "tags">; text: string };

export function queryChips(query: LibraryQuery): QueryChip[] {
  const chips: QueryChip[] = [];
  (query.keyword ?? []).forEach((term, index) => {
    chips.push({ field: "keyword", index, text: QUERY_FIELD_UI.keyword.chipText([term]) });
  });
  for (const side of ["all", "none"] as const) {
    query.tags[side].forEach((term, index) => {
      const text = QUERY_FIELD_UI.tags.chipText({ term, negated: side === "none" });
      chips.push({ field: "tags", side, index, text });
    });
  }
  if (query.added !== null) {
    chips.push({ field: "added", text: QUERY_FIELD_UI.added.chipText(query.added) });
  }
  if (query.lastPlayed !== null) {
    chips.push({ field: "lastPlayed", text: QUERY_FIELD_UI.lastPlayed.chipText(query.lastPlayed) });
  }
  if (query.duration !== null) {
    chips.push({ field: "duration", text: QUERY_FIELD_UI.duration.chipText(query.duration) });
  }
  if (query.bookmarked !== null) {
    chips.push({ field: "bookmarked", text: QUERY_FIELD_UI.bookmarked.chipText(query.bookmarked) });
  }
  if (query.error !== null) {
    chips.push({ field: "error", text: QUERY_FIELD_UI.error.chipText(query.error) });
  }
  if (query.extra !== null) {
    chips.push({ field: "extra", text: QUERY_FIELD_UI.extra.chipText(query.extra) });
  }
  return chips;
}

/**
 * チップを外した検索条件。欄を外すと、extra にある同じ種類の項が欄へ上がることがある（normalizeQuery の寄せ方）。
 * 外して正規形にできないことはない（項が減るだけ）ので、失敗は呼び出し側の誤りとして投げる
 */
export function removeChip(query: LibraryQuery, chip: QueryChip): LibraryQuery {
  const next = withoutChip(query, chip);
  const result = tryNormalizeQuery(next);
  if (!result.ok) throw new Error(result.message);
  return result.query;
}

function withoutChip(query: LibraryQuery, chip: QueryChip): LibraryQuery {
  switch (chip.field) {
    case "keyword":
      return { ...query, keyword: (query.keyword ?? []).filter((_, i) => i !== chip.index) };
    case "tags":
      return {
        ...query,
        tags: {
          ...query.tags,
          [chip.side]: query.tags[chip.side].filter((_, i) => i !== chip.index),
        },
      };
    default:
      return { ...query, [chip.field]: null };
  }
}
