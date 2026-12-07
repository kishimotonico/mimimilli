import {
  formatKeyword,
  type Condition,
  type LibraryQuery,
  type QueryField,
  type TagTerm,
} from "@mimimilli/shared";
import {
  conditionSentence,
  dateCondValue,
  durationRangeValue,
  LABELS,
  tagValue,
  wordingText,
} from "./conditionSentence.ts";

/** チップ1つの値。tags は1つのタグと NOT かどうか、ほかは欄の値そのまま */
type ChipValue = {
  [K in QueryField]: K extends "tags"
    ? { term: TagTerm; negated: boolean }
    : NonNullable<LibraryQuery[K]>;
};

export interface QueryFieldUi<K extends QueryField> {
  label: string;
  chipText: (value: ChipValue[K]) => string;
}

const present = (value: boolean) => (value ? "あり" : "なし");

function labeled(label: string, value: string): string {
  return wordingText({ label, value });
}

export const QUERY_FIELD_UI: { [K in QueryField]: QueryFieldUi<K> } = {
  keyword: { label: LABELS.keyword, chipText: (terms) => formatKeyword(terms) },
  tags: {
    label: LABELS.tag,
    chipText: ({ term, negated }) =>
      negated ? labeled(LABELS.tag, tagValue(term)) : tagValue(term),
  },
  added: {
    label: LABELS.added,
    chipText: (value) =>
      labeled(LABELS.added, value.kind === "year" ? `${value.year}年` : dateCondValue(value)),
  },
  lastPlayed: {
    label: LABELS.lastPlayed,
    chipText: (value) => {
      if (value.kind === "exists") return labeled(LABELS.lastPlayed, present(true));
      if (value.kind === "missing") return labeled(LABELS.lastPlayed, present(false));
      return labeled(LABELS.lastPlayed, dateCondValue(value));
    },
  },
  duration: {
    label: LABELS.duration,
    chipText: ({ minMin, maxMin }) => labeled(LABELS.duration, durationRangeValue(minMin, maxMin)),
  },
  bookmarked: {
    label: LABELS.bookmarked,
    chipText: (value) => labeled(LABELS.bookmarked, present(value)),
  },
  error: { label: LABELS.error, chipText: (value) => labeled(LABELS.error, present(value)) },
  extra: {
    label: LABELS.extra,
    chipText: (condition: Condition) => conditionSentence(condition),
  },
};
