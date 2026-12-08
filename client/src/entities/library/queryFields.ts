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
  conditionSegments,
  durationRangeValue,
  QUERY_LABELS,
  segmentsText,
  tagValue,
  wordingSegments,
  type SentenceSegment,
} from "./conditionSentence";

/** チップ1つの値。tags は1つのタグと NOT かどうか、ほかは欄の値そのまま */
type ChipValue = {
  [K in QueryField]: K extends "tags"
    ? { term: TagTerm; negated: boolean }
    : NonNullable<LibraryQuery[K]>;
};

export interface QueryFieldUi<K extends QueryField> {
  label: string;
  /** チップの文言の部分（ラベル・演算子・値）。つなげると chipText */
  chipSegments: (value: ChipValue[K]) => SentenceSegment[];
  chipText: (value: ChipValue[K]) => string;
}

function fieldUi<K extends QueryField>(
  label: string,
  chipSegments: (value: ChipValue[K]) => SentenceSegment[],
): QueryFieldUi<K> {
  return { label, chipSegments, chipText: (value) => segmentsText(chipSegments(value)) };
}

const valueOnly = (text: string): SentenceSegment[] => [{ kind: "value", text }];

export const QUERY_FIELD_UI: { [K in QueryField]: QueryFieldUi<K> } = {
  keyword: fieldUi(QUERY_LABELS.keyword, (terms) => valueOnly(formatKeyword(terms))),
  tags: fieldUi(QUERY_LABELS.tag, ({ term, negated }) =>
    negated
      ? wordingSegments({ label: QUERY_LABELS.tag, value: tagValue(term) })
      : valueOnly(tagValue(term)),
  ),
  added: fieldUi(QUERY_LABELS.added, (value) => conditionSegments(addedFieldCondition(value))),
  lastPlayed: fieldUi(QUERY_LABELS.lastPlayed, (value) =>
    conditionSegments(lastPlayedFieldCondition(value)),
  ),
  duration: fieldUi(QUERY_LABELS.duration, ({ minMin, maxMin }) =>
    wordingSegments({ label: QUERY_LABELS.duration, value: durationRangeValue(minMin, maxMin) }),
  ),
  bookmarked: fieldUi(QUERY_LABELS.bookmarked, (value) =>
    conditionSegments(flagFieldCondition(value, "bookmarked")),
  ),
  error: fieldUi(QUERY_LABELS.error, (value) =>
    conditionSegments(flagFieldCondition(value, "hasError")),
  ),
  extra: fieldUi(QUERY_LABELS.extra, (condition) => conditionSegments(condition)),
};
