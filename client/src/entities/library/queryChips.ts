// 検索条件を、画面に並べるチップの列にする。文言は QUERY_FIELD_UI の chipSegments（ラベル・演算子・値）と chipText。
// 欄ごとに、キーワードは語ごと、タグは項ごと、ほかは欄の値1つ、extra は全体で1つ。
import {
  changedFields,
  tryNormalizeQuery,
  type LibraryQuery,
  type QueryField,
} from "@mimimilli/shared";
import { termKey } from "./model/queryEdits";
import type { SentenceSegment } from "./conditionSentence";
import { QUERY_FIELD_UI } from "./queryFields";

interface ChipText {
  text: string;
  /** 文言の部分。つなげると text */
  segments: SentenceSegment[];
}

export type QueryChip = (
  | { field: "keyword"; index: number }
  | { field: "tags"; side: "all" | "none"; index: number }
  | { field: Exclude<QueryField, "keyword" | "tags"> }
) &
  ChipText;

function textOf<K extends QueryField>(
  field: K,
  value: Parameters<(typeof QUERY_FIELD_UI)[K]["chipSegments"]>[0],
): ChipText {
  const ui = QUERY_FIELD_UI[field] as {
    chipSegments: (value: unknown) => SentenceSegment[];
    chipText: (value: unknown) => string;
  };
  return { text: ui.chipText(value), segments: ui.chipSegments(value) };
}

export function queryChips(query: LibraryQuery): QueryChip[] {
  const chips: QueryChip[] = [];
  (query.keyword ?? []).forEach((term, index) => {
    chips.push({ field: "keyword", index, ...textOf("keyword", [term]) });
  });
  for (const side of ["all", "none"] as const) {
    query.tags[side].forEach((term, index) => {
      chips.push({
        field: "tags",
        side,
        index,
        ...textOf("tags", { term, negated: side === "none" }),
      });
    });
  }
  if (query.added !== null) {
    chips.push({ field: "added", ...textOf("added", query.added) });
  }
  if (query.lastPlayed !== null) {
    chips.push({ field: "lastPlayed", ...textOf("lastPlayed", query.lastPlayed) });
  }
  if (query.duration !== null) {
    chips.push({ field: "duration", ...textOf("duration", query.duration) });
  }
  if (query.bookmarked !== null) {
    chips.push({ field: "bookmarked", ...textOf("bookmarked", query.bookmarked) });
  }
  if (query.error !== null) {
    chips.push({ field: "error", ...textOf("error", query.error) });
  }
  if (query.extra !== null) {
    chips.push({ field: "extra", ...textOf("extra", query.extra) });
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

/** 保存の検索条件に無いチップか（保存と違うチップに点を付ける）。タグ・キーワードは項ごと、ほかは欄ごとに比べる */
export function isModifiedChip(chip: QueryChip, query: LibraryQuery, saved: LibraryQuery): boolean {
  switch (chip.field) {
    case "tags": {
      const term = query.tags[chip.side][chip.index]!;
      return !saved.tags[chip.side].some((item) => termKey(item) === termKey(term));
    }
    case "keyword": {
      const term = query.keyword![chip.index]!;
      return !(saved.keyword ?? []).some(
        (item) => item.text === term.text && item.exclude === term.exclude,
      );
    }
    default:
      return changedFields(saved, query).includes(chip.field);
  }
}
