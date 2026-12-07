import {
  addedFieldCondition,
  flagFieldCondition,
  formatKeyword,
  lastPlayedFieldCondition,
  type LibraryQuery,
  type QueryField,
  type TagTerm,
} from "@mimimilli/shared";
import {
  conditionSentence,
  durationRangeValue,
  QUERY_LABELS,
  tagValue,
  wordingText,
} from "./conditionSentence";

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

export const QUERY_FIELD_UI: { [K in QueryField]: QueryFieldUi<K> } = {
  keyword: { label: QUERY_LABELS.keyword, chipText: (terms) => formatKeyword(terms) },
  tags: {
    label: QUERY_LABELS.tag,
    chipText: ({ term, negated }) =>
      negated ? wordingText({ label: QUERY_LABELS.tag, value: tagValue(term) }) : tagValue(term),
  },
  added: {
    label: QUERY_LABELS.added,
    chipText: (value) => conditionSentence(addedFieldCondition(value)),
  },
  lastPlayed: {
    label: QUERY_LABELS.lastPlayed,
    chipText: (value) => conditionSentence(lastPlayedFieldCondition(value)),
  },
  duration: {
    label: QUERY_LABELS.duration,
    chipText: ({ minMin, maxMin }) =>
      wordingText({ label: QUERY_LABELS.duration, value: durationRangeValue(minMin, maxMin) }),
  },
  bookmarked: {
    label: QUERY_LABELS.bookmarked,
    chipText: (value) => conditionSentence(flagFieldCondition(value, "bookmarked")),
  },
  error: {
    label: QUERY_LABELS.error,
    chipText: (value) => conditionSentence(flagFieldCondition(value, "hasError")),
  },
  extra: {
    label: QUERY_LABELS.extra,
    chipText: (condition) => conditionSentence(condition),
  },
};
