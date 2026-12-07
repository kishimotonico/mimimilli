import type {
  Condition,
  DateCond,
  DayOp,
  IsoDate,
  Predicate,
  PredicateType,
} from "@mimimilli/shared";

export interface PredicateWording {
  label: string;
  value: string;
}

const DAYS_PER_YEAR = 365;

export function formatDate(date: IsoDate): string {
  return date.replace(/-/g, "/");
}

function dayOpValue(op: DayOp, days: number): string {
  const amount = days % DAYS_PER_YEAR === 0 ? `${days / DAYS_PER_YEAR}年` : `${days}日`;
  return `${amount}${op === "within" ? "以内" : "より前"}`;
}

function rangeValue(from: string | null | undefined, to: string | null | undefined): string {
  return `${from ?? ""}〜${to ?? ""}`;
}

function dateRangeValue(from?: IsoDate | null, to?: IsoDate | null): string {
  return rangeValue(from && formatDate(from), to && formatDate(to));
}

/** 日数・日付の範囲の値。追加日・最終再生で共通 */
export function dateCondValue(cond: DateCond): string {
  if (cond.kind === "range") return dateRangeValue(cond.from, cond.to);
  return dayOpValue(cond.kind, cond.days);
}

/** 60の倍数なら分、そうでなければ分と秒 */
export function durationBoundValue(sec: number): string {
  const minutes = Math.floor(sec / 60);
  const seconds = sec % 60;
  if (seconds === 0) return `${minutes}分`;
  return minutes === 0 ? `${seconds}秒` : `${minutes}分${seconds}秒`;
}

export function durationRangeValue(minMin: number | null, maxMin: number | null): string {
  if (minMin !== null && maxMin !== null) return `${minMin}〜${maxMin}分`;
  return rangeValue(
    minMin === null ? null : durationBoundValue(minMin * 60),
    maxMin === null ? null : durationBoundValue(maxMin * 60),
  );
}

export function tagValue(
  term: { kind: "tag"; tag: string } | { kind: "under"; path: string },
): string {
  return term.kind === "tag" ? term.tag : `${term.path}/*`;
}

export const QUERY_LABELS = {
  tag: "タグ",
  keyword: "キーワード",
  added: "追加日",
  lastPlayed: "最終再生",
  duration: "長さ",
  bookmarked: "お気に入り",
  error: "エラー",
  extra: "条件式",
} as const;

const PRESENT = "あり";
const ABSENT = "なし";

type PredicateOf<T extends PredicateType> = Extract<Predicate, { type: T }>;

/** 述語の「種類: 値」の書き方。チップの文言と条件式の文が共有する */
export const PREDICATE_WORDING: { [T in PredicateType]: (p: PredicateOf<T>) => PredicateWording } =
  {
    tag: (p) => ({ label: QUERY_LABELS.tag, value: p.tag }),
    tagUnder: (p) => ({
      label: QUERY_LABELS.tag,
      value: tagValue({ kind: "under", path: p.path }),
    }),
    text: (p) => ({ label: QUERY_LABELS.keyword, value: p.q }),
    added: (p) => ({ label: QUERY_LABELS.added, value: dayOpValue(p.op, p.days) }),
    addedRange: (p) => ({ label: QUERY_LABELS.added, value: dateRangeValue(p.from, p.to) }),
    addedYear: (p) => ({ label: QUERY_LABELS.added, value: `${p.year}年` }),
    played: (p) => ({
      label: QUERY_LABELS.lastPlayed,
      value: "op" in p ? dayOpValue(p.op, p.days) : PRESENT,
    }),
    playedRange: (p) => ({ label: QUERY_LABELS.lastPlayed, value: dateRangeValue(p.from, p.to) }),
    duration: (p) => {
      const bound = durationBoundValue(p.sec);
      return { label: QUERY_LABELS.duration, value: p.op === "gte" ? `${bound}〜` : `〜${bound}` };
    },
    bookmarked: () => ({ label: QUERY_LABELS.bookmarked, value: PRESENT }),
    hasError: () => ({ label: QUERY_LABELS.error, value: PRESENT }),
  };

/** 文の部分。ラベル（`タグ:`）と演算子（`and`・`or`・`not`・かっこ）は薄く、値は本文の色で描くために分ける。空白は部分の文字列に含め、つなげると文になる */
export interface SentenceSegment {
  kind: "label" | "op" | "value";
  text: string;
}

export function segmentsText(segments: readonly SentenceSegment[]): string {
  return segments.map((segment) => segment.text).join("");
}

export function wordingSegments({ label, value }: PredicateWording): SentenceSegment[] {
  return [
    { kind: "label", text: `${label}:` },
    { kind: "value", text: ` ${value}` },
  ];
}

export function wordingText(wording: PredicateWording): string {
  return segmentsText(wordingSegments(wording));
}

function predicateWording(predicate: Predicate): PredicateWording {
  return (PREDICATE_WORDING[predicate.type] as (p: Predicate) => PredicateWording)(predicate);
}

function isPresenceOnly(predicate: Predicate): boolean {
  return (
    predicate.type === "bookmarked" ||
    predicate.type === "hasError" ||
    (predicate.type === "played" && !("op" in predicate))
  );
}

type Context = "and" | "or" | "not" | null;

function flatten(type: "and" | "or", children: Condition[]): Condition[] {
  return children.flatMap((child) =>
    child.type === type ? flatten(type, child.children) : [child],
  );
}

function render(condition: Condition, context: Context): SentenceSegment[] {
  switch (condition.type) {
    case "and":
    case "or": {
      const operands = flatten(condition.type, condition.children);
      if (operands.length === 1) return render(operands[0]!, context);
      const parts = operands.flatMap((child, index): SentenceSegment[] => [
        ...(index === 0 ? [] : [{ kind: "op" as const, text: ` ${condition.type} ` }]),
        ...render(child, condition.type),
      ]);
      return context !== null && context !== condition.type
        ? [{ kind: "op", text: "(" }, ...parts, { kind: "op", text: ")" }]
        : parts;
    }
    case "not": {
      const child = condition.child;
      if (child.type === "not") return render(child.child, context);
      if (child.type !== "and" && child.type !== "or" && isPresenceOnly(child)) {
        return wordingSegments({ ...predicateWording(child), value: ABSENT });
      }
      return [{ kind: "op", text: "not " }, ...render(child, "not")];
    }
    default:
      return wordingSegments(predicateWording(condition));
  }
}

/** 条件式を読み取り専用の文の部分にする。正規形（空の and・or を含まない）が前提。読み戻せることは約束しない */
export function conditionSegments(condition: Condition): SentenceSegment[] {
  return render(condition, null);
}

export function conditionSentence(condition: Condition): string {
  return segmentsText(conditionSegments(condition));
}
