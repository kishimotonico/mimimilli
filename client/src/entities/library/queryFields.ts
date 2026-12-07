import {
  formatKeyword,
  QUERY_FIELDS,
  type Condition,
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

/** 欄の値が条件1つになる欄の文言。述語の表を通るので、条件式の文と同じ文言になる */
function singleConditionText(condition: Condition | undefined): string {
  return conditionSentence(condition as Condition);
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
    chipText: (value) => singleConditionText(QUERY_FIELDS.added.toConditions(value)[0]),
  },
  lastPlayed: {
    label: QUERY_LABELS.lastPlayed,
    chipText: (value) => singleConditionText(QUERY_FIELDS.lastPlayed.toConditions(value)[0]),
  },
  duration: {
    label: QUERY_LABELS.duration,
    chipText: ({ minMin, maxMin }) =>
      wordingText({ label: QUERY_LABELS.duration, value: durationRangeValue(minMin, maxMin) }),
  },
  bookmarked: {
    label: QUERY_LABELS.bookmarked,
    chipText: (value) => singleConditionText(QUERY_FIELDS.bookmarked.toConditions(value)[0]),
  },
  error: {
    label: QUERY_LABELS.error,
    chipText: (value) => singleConditionText(QUERY_FIELDS.error.toConditions(value)[0]),
  },
  extra: {
    label: QUERY_LABELS.extra,
    chipText: (condition) => conditionSentence(condition),
  },
};
