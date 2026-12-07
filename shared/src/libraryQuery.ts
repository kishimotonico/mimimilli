// ライブラリの検索条件（ADR-0049）。欄を持つ1つの記録で、保存形・route・URL・API の型の正本。
// 欄ごとの処理（スキーマ・空の判定・木への写し・同じかどうか）は QUERY_FIELDS の表に集める。
import { z } from "zod";
import {
  conditionKey,
  EMPTY_CONDITION,
  MAX_CONDITION_CHILDREN,
  usesBookmarked,
  type Condition,
} from "./condition.ts";
import type { IsoDate } from "./dateValue.ts";
import { exceedsChildLimit, extraSchema, normalizeTree } from "./extraCondition.ts";
import { isoDateSchema, tagPathSchema, yearSchema } from "./predicateParts.ts";
import { groupPredicate, type GroupBy } from "./groupFilter.ts";
import { hasQuote, keywordKey, type KeywordTerm } from "./queryKeyword.ts";
import { normalizeTag, tagSchema, type NormalizedTag, type TagPath } from "./tagNormalize.ts";

export {
  formatKeyword,
  normalizeSearchQuery,
  parseKeyword,
  type KeywordTerm,
} from "./queryKeyword.ts";

export type TagTerm = { kind: "tag"; tag: NormalizedTag } | { kind: "under"; path: TagPath };

export type DateCond =
  | { kind: "within"; days: number }
  | { kind: "before"; days: number }
  | { kind: "range"; from: IsoDate | null; to: IsoDate | null };

export interface LibraryQuery {
  /** 打った順。空の配列は持たず null */
  keyword: KeywordTerm[] | null;
  /** none は画面で NOT */
  tags: { all: TagTerm[]; none: TagTerm[] };
  added: DateCond | { kind: "year"; year: string } | null;
  lastPlayed: DateCond | { kind: "exists" } | { kind: "missing" } | null;
  /** 分の整数。両端を含む */
  duration: { minMin: number | null; maxMin: number | null } | null;
  bookmarked: boolean | null;
  error: boolean | null;
  /** 画面の「条件式」。検証と正規化は conditionSchema で行う */
  extra: Condition | null;
}

export type QueryField = keyof LibraryQuery;

export const MAX_KEYWORD_TERMS = 10;
export const MAX_TAG_TERMS = 80;
export const MAX_DAYS = 36500;
export const MAX_DURATION_MIN = 6000;
/** 重複を落とす前の生の配列の上限（上限の4倍） */
const MAX_RAW_KEYWORD_TERMS = MAX_KEYWORD_TERMS * 4;
const MAX_RAW_TAG_TERMS = MAX_TAG_TERMS * 4;

export const EMPTY_QUERY: LibraryQuery = {
  keyword: null,
  tags: { all: [], none: [] },
  added: null,
  lastPlayed: null,
  duration: null,
  bookmarked: null,
  error: null,
  extra: null,
};

// ── 欄のスキーマ ─────────────────────────────────────────────

const daysSchema = z.number().int().min(1).max(MAX_DAYS);

const rangeSchema = z
  .strictObject({
    kind: z.literal("range"),
    from: isoDateSchema.nullable(),
    to: isoDateSchema.nullable(),
  })
  .refine((range) => range.from !== null || range.to !== null, {
    message: "日付の範囲は始めか終わりのどちらかが必要です",
  })
  .refine((range) => range.from === null || range.to === null || range.from <= range.to, {
    message: "日付の範囲は始めが終わりより後です",
  });

const dateCondSchema = z.union([
  z.strictObject({ kind: z.literal("within"), days: daysSchema }),
  z.strictObject({ kind: z.literal("before"), days: daysSchema }),
  rangeSchema,
]);

const yearCondSchema = z.strictObject({ kind: z.literal("year"), year: yearSchema });

const keywordTermSchema = z.strictObject({ text: z.string(), exclude: z.boolean() });

/** 語の検証。空の語は落とし、同じキーと印の語は後を落とす。含むと除外の衝突・10語超・引用符・前後の空白は不可 */
const keywordSchema = z
  .array(keywordTermSchema)
  .max(MAX_RAW_KEYWORD_TERMS, { message: `語は${MAX_RAW_KEYWORD_TERMS}個までです` })
  .transform((terms, ctx): KeywordTerm[] | null => {
    const kept: KeywordTerm[] = [];
    const included = new Set<string>();
    const excluded = new Set<string>();
    for (const term of terms) {
      if (term.text === "") continue;
      if (hasQuote(term.text) || term.text !== term.text.trim()) {
        ctx.addIssue({ code: "custom", message: "引用符を含む語・前後に空白のある語は使えません" });
        return z.NEVER;
      }
      const key = keywordKey(term.text);
      const same = term.exclude ? excluded : included;
      const opposite = term.exclude ? included : excluded;
      if (opposite.has(key)) {
        ctx.addIssue({ code: "custom", message: "同じ語を含むと除外の両方には置けません" });
        return z.NEVER;
      }
      if (same.has(key)) continue;
      same.add(key);
      kept.push({ text: term.text, exclude: term.exclude });
    }
    if (kept.length > MAX_KEYWORD_TERMS) {
      ctx.addIssue({ code: "custom", message: `語は${MAX_KEYWORD_TERMS}個までです` });
      return z.NEVER;
    }
    return kept.length === 0 ? null : kept;
  })
  .nullable()
  .transform((terms) => terms ?? null);

const tagTermSchema = z.union([
  z.strictObject({
    kind: z.literal("tag"),
    tag: tagSchema.transform((tag) => normalizeTag(tag) as NormalizedTag),
  }),
  z.strictObject({ kind: z.literal("under"), path: tagPathSchema }),
]);

const tagTermKey = (term: TagTerm): string =>
  term.kind === "tag" ? `tag:${term.tag}` : `under:${term.path}`;

function dedupeTagTerms(terms: TagTerm[]): TagTerm[] {
  const seen = new Set<string>();
  return terms.filter((term) => {
    const key = tagTermKey(term);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const tagsSchema = z
  .strictObject({
    all: z
      .array(tagTermSchema)
      .max(MAX_RAW_TAG_TERMS, { message: `タグは片側${MAX_RAW_TAG_TERMS}個までです` }),
    none: z
      .array(tagTermSchema)
      .max(MAX_RAW_TAG_TERMS, { message: `タグは片側${MAX_RAW_TAG_TERMS}個までです` }),
  })
  .transform((tags, ctx) => {
    const all = dedupeTagTerms(tags.all);
    const none = dedupeTagTerms(tags.none);
    const allKeys = new Set(all.map(tagTermKey));
    if (none.some((term) => allKeys.has(tagTermKey(term)))) {
      ctx.addIssue({ code: "custom", message: "同じタグを含むと除外の両方には置けません" });
      return z.NEVER;
    }
    if (all.length + none.length > MAX_TAG_TERMS) {
      ctx.addIssue({ code: "custom", message: `タグは${MAX_TAG_TERMS}個までです` });
      return z.NEVER;
    }
    return { all, none };
  });

const minuteSchema = z.number().int().min(0).max(MAX_DURATION_MIN);

const durationSchema = z
  .strictObject({ minMin: minuteSchema.nullable(), maxMin: minuteSchema.nullable() })
  .refine((d) => d.minMin === null || d.maxMin === null || d.minMin <= d.maxMin, {
    message: "長さの下限が上限より大きいです",
  })
  .transform((d) => {
    const minMin = d.minMin === 0 ? null : d.minMin;
    return minMin === null && d.maxMin === null ? null : { minMin, maxMin: d.maxMin };
  })
  .nullable()
  .transform((d) => d ?? null);

// ── 欄の定義の表 ─────────────────────────────────────────────

export interface QueryFieldDef<T> {
  schema: z.ZodType<T, unknown>;
  isEmpty: (value: T) => boolean;
  /** ルートの and の子にする条件 */
  toConditions: (value: T) => Condition[];
  same: (a: T, b: T) => boolean;
  /**
   * extra の項を欄へ寄せる。toConditions のちょうど逆。欄に入れた検索条件、欄と同じ意味で捨てる "same"、
   * 寄せない（形が違う・欄の検証を通らない・別の値がある）null を返す
   */
  absorb: (query: LibraryQuery, term: Condition) => LibraryQuery | "same" | null;
}

type Absorbed = LibraryQuery | "same" | null;

/** 欄に候補の値を入れる。欄の検証を通らなければ null、今の値と同じなら "same" */
function settle<K extends QueryField>(query: LibraryQuery, field: K, next: unknown): Absorbed {
  const def = QUERY_FIELDS[field] as QueryFieldDef<LibraryQuery[K]>;
  const parsed = def.schema.safeParse(next);
  if (!parsed.success) return null;
  if (def.same(query[field], parsed.data)) return "same";
  return { ...query, [field]: parsed.data };
}

/** 1つの値を取る欄（日付・あり/なし）。今が空なら入れ、同じ値なら捨て、別の値なら寄せない */
function absorbFlag(
  query: LibraryQuery,
  term: Condition,
  field: "bookmarked" | "error",
  predicate: "bookmarked" | "hasError",
): Absorbed {
  if (term.type === predicate) return settleSingle(query, field, true);
  if (term.type === "not" && term.child.type === predicate) {
    return settleSingle(query, field, false);
  }
  return null;
}

function settleSingle<K extends QueryField>(
  query: LibraryQuery,
  field: K,
  next: unknown,
): Absorbed {
  if (query[field] === null) return settle(query, field, next);
  const parsed = QUERY_FIELDS[field].schema.safeParse(next);
  if (!parsed.success) return null;
  return (QUERY_FIELDS[field] as QueryFieldDef<LibraryQuery[K]>).same(
    query[field],
    parsed.data as LibraryQuery[K],
  )
    ? "same"
    : null;
}

const rangeValue = (term: { from?: IsoDate; to?: IsoDate }) => ({
  kind: "range" as const,
  from: term.from ?? null,
  to: term.to ?? null,
});

const sameSet = (a: readonly string[], b: readonly string[]): boolean => {
  const left = new Set(a);
  const right = new Set(b);
  return left.size === right.size && [...left].every((key) => right.has(key));
};

type DateValue = NonNullable<LibraryQuery["added"] | LibraryQuery["lastPlayed"]>;

function sameDateValue(a: DateValue | null, b: DateValue | null): boolean {
  if (a === null || b === null) return a === b;
  switch (a.kind) {
    case "within":
    case "before":
      return b.kind === a.kind && b.days === a.days;
    case "range":
      return b.kind === "range" && a.from === b.from && a.to === b.to;
    case "year":
      return b.kind === "year" && a.year === b.year;
    case "exists":
    case "missing":
      return b.kind === a.kind;
  }
}

function rangeBounds(range: { from: IsoDate | null; to: IsoDate | null }) {
  return {
    ...(range.from === null ? {} : { from: range.from }),
    ...(range.to === null ? {} : { to: range.to }),
  };
}

/** 追加日の欄の値が表す条件（欄の値は条件1つになる） */
export function addedFieldCondition(value: NonNullable<LibraryQuery["added"]>): Condition {
  return value.kind === "year" ? { type: "addedYear", year: value.year } : addedCondition(value);
}

/** 最終再生の欄の値が表す条件（欄の値は条件1つになる） */
export function lastPlayedFieldCondition(
  value: NonNullable<LibraryQuery["lastPlayed"]>,
): Condition {
  if (value.kind === "exists") return { type: "played" };
  if (value.kind === "missing") return { type: "not", child: { type: "played" } };
  return playedCondition(value);
}

/** お気に入り・エラーの欄の値が表す条件 */
export function flagFieldCondition(
  value: boolean,
  predicate: "bookmarked" | "hasError",
): Condition {
  return value ? { type: predicate } : { type: "not", child: { type: predicate } };
}

function addedCondition(value: DateCond): Condition {
  return value.kind === "range"
    ? { type: "addedRange", ...rangeBounds(value) }
    : { type: "added", op: value.kind, days: value.days };
}

function playedCondition(value: DateCond): Condition {
  return value.kind === "range"
    ? { type: "playedRange", ...rangeBounds(value) }
    : { type: "played", op: value.kind, days: value.days };
}

const textCondition = (term: KeywordTerm): Condition =>
  term.exclude
    ? { type: "not", child: { type: "text", q: term.text } }
    : { type: "text", q: term.text };

const tagCondition = (term: TagTerm): Condition =>
  term.kind === "tag" ? { type: "tag", tag: term.tag } : { type: "tagUnder", path: term.path };

const flag = (value: boolean | null, predicate: "bookmarked" | "hasError"): Condition[] =>
  value === null ? [] : [flagFieldCondition(value, predicate)];

/** 欄の名前をキーにした表。Record なので、欄を足したときの書き忘れは型検査で分かる */
export const QUERY_FIELDS: { [K in QueryField]: QueryFieldDef<LibraryQuery[K]> } = {
  keyword: {
    schema: keywordSchema,
    isEmpty: (value) => value === null,
    toConditions: (value) => (value ?? []).map(textCondition),
    same: (a, b) => {
      const keys = (terms: LibraryQuery["keyword"], exclude: boolean) =>
        (terms ?? []).filter((t) => t.exclude === exclude).map((t) => keywordKey(t.text));
      return sameSet(keys(a, false), keys(b, false)) && sameSet(keys(a, true), keys(b, true));
    },
    absorb: (query, term) => {
      const found =
        term.type === "text"
          ? { text: term.q, exclude: false }
          : term.type === "not" && term.child.type === "text"
            ? { text: term.child.q, exclude: true }
            : null;
      return found === null ? null : settle(query, "keyword", [...(query.keyword ?? []), found]);
    },
  },
  tags: {
    schema: tagsSchema,
    isEmpty: (value) => value.all.length === 0 && value.none.length === 0,
    toConditions: (value) => [
      ...value.all.map(tagCondition),
      ...value.none.map((term): Condition => ({ type: "not", child: tagCondition(term) })),
    ],
    same: (a, b) =>
      sameSet(a.all.map(tagTermKey), b.all.map(tagTermKey)) &&
      sameSet(a.none.map(tagTermKey), b.none.map(tagTermKey)),
    absorb: (query, term) => {
      const negated = term.type === "not";
      const inner = term.type === "not" ? term.child : term;
      const found: TagTerm | null =
        inner.type === "tag"
          ? { kind: "tag", tag: inner.tag as NormalizedTag }
          : inner.type === "tagUnder"
            ? { kind: "under", path: inner.path }
            : null;
      if (found === null) return null;
      const { all, none } = query.tags;
      return settle(
        query,
        "tags",
        negated ? { all, none: [...none, found] } : { all: [...all, found], none },
      );
    },
  },
  added: {
    schema: z.union([dateCondSchema, yearCondSchema]).nullable(),
    isEmpty: (value) => value === null,
    toConditions: (value) => {
      return value === null ? [] : [addedFieldCondition(value)];
    },
    same: (a, b) => sameDateValue(a, b),
    absorb: (query, term) => {
      switch (term.type) {
        case "added":
          return "op" in term
            ? settleSingle(query, "added", { kind: term.op, days: term.days })
            : null;
        case "addedYear":
          return settleSingle(query, "added", { kind: "year", year: term.year });
        case "addedRange":
          return settleSingle(query, "added", rangeValue(term));
        default:
          return null;
      }
    },
  },
  lastPlayed: {
    schema: z
      .union([
        dateCondSchema,
        z.strictObject({ kind: z.literal("exists") }),
        z.strictObject({ kind: z.literal("missing") }),
      ])
      .nullable(),
    isEmpty: (value) => value === null,
    toConditions: (value) => {
      return value === null ? [] : [lastPlayedFieldCondition(value)];
    },
    same: (a, b) => sameDateValue(a, b),
    absorb: (query, term) => {
      switch (term.type) {
        case "played":
          return settleSingle(
            query,
            "lastPlayed",
            "op" in term ? { kind: term.op, days: term.days } : { kind: "exists" },
          );
        case "playedRange":
          return settleSingle(query, "lastPlayed", rangeValue(term));
        case "not":
          return term.child.type === "played" && !("op" in term.child)
            ? settleSingle(query, "lastPlayed", { kind: "missing" })
            : null;
        default:
          return null;
      }
    },
  },
  duration: {
    schema: durationSchema,
    isEmpty: (value) => value === null,
    toConditions: (value) => {
      if (value === null) return [];
      const conditions: Condition[] = [];
      if (value.minMin !== null) {
        conditions.push({ type: "duration", op: "gte", sec: value.minMin * 60 });
      }
      if (value.maxMin !== null) {
        conditions.push({ type: "duration", op: "lte", sec: value.maxMin * 60 });
      }
      return conditions;
    },
    same: (a, b) => a?.minMin === b?.minMin && a?.maxMin === b?.maxMin,
    absorb: (query, term) => {
      if (term.type !== "duration" || term.sec % 60 !== 0) return null;
      const minutes = term.sec / 60;
      const lower = term.op === "gte";
      // 下限 0 は欄では「指定なし」に畳まれ、長さ不明の作品の扱いが変わるので寄せない
      if (lower && minutes === 0) return null;
      const current = query.duration;
      const existing = lower ? current?.minMin : current?.maxMin;
      if (existing !== null && existing !== undefined) return existing === minutes ? "same" : null;
      return settle(query, "duration", {
        minMin: lower ? minutes : (current?.minMin ?? null),
        maxMin: lower ? (current?.maxMin ?? null) : minutes,
      });
    },
  },
  bookmarked: {
    schema: z.boolean().nullable(),
    isEmpty: (value) => value === null,
    toConditions: (value) => flag(value, "bookmarked"),
    same: (a, b) => a === b,
    absorb: (query, term) => absorbFlag(query, term, "bookmarked", "bookmarked"),
  },
  error: {
    schema: z.boolean().nullable(),
    isEmpty: (value) => value === null,
    toConditions: (value) => flag(value, "hasError"),
    same: (a, b) => a === b,
    absorb: (query, term) => absorbFlag(query, term, "error", "hasError"),
  },
  extra: {
    schema: extraSchema,
    isEmpty: (value) => value === null,
    toConditions: (value) => (value === null ? [] : [value]),
    same: (a, b) => sameSet(extraParts(a).map(conditionKey), extraParts(b).map(conditionKey)),
    absorb: () => null,
  },
};

export const QUERY_FIELD_NAMES = Object.keys(QUERY_FIELDS) as QueryField[];

/** どの欄も空（全作品） */
export function isEmptyQuery(query: LibraryQuery): boolean {
  return QUERY_FIELD_NAMES.every((field) =>
    (QUERY_FIELDS[field] as QueryFieldDef<unknown>).isEmpty(query[field]),
  );
}

const libraryQueryFieldsSchema = z.strictObject({
  keyword: QUERY_FIELDS.keyword.schema,
  tags: QUERY_FIELDS.tags.schema,
  added: QUERY_FIELDS.added.schema,
  lastPlayed: QUERY_FIELDS.lastPlayed.schema,
  duration: QUERY_FIELDS.duration.schema,
  bookmarked: QUERY_FIELDS.bookmarked.schema,
  error: QUERY_FIELDS.error.schema,
  extra: QUERY_FIELDS.extra.schema,
});

/** 欄の検証を通った検索条件を正規形にして返す。API・保存・DB・URL の入口はすべてこのスキーマを通す */
export const libraryQuerySchema: z.ZodType<LibraryQuery, unknown> =
  libraryQueryFieldsSchema.transform((query, ctx) => {
    const normalized = absorbExtra(query);
    if (normalized === null) {
      ctx.addIssue({ code: "custom", message: OVERSIZED_EXTRA_MESSAGE });
      return z.NEVER;
    }
    return normalized;
  });

const OVERSIZED_EXTRA_MESSAGE = `正規化したあとの条件式の and・or の子は${MAX_CONDITION_CHILDREN}個までです`;

/**
 * 検索条件を正規形にする。各欄を欄のスキーマに通して正規形にし（通らなければ呼び出し側の誤りとして例外）、
 * extra の木を正規化して、根の and の項を前から欄へ寄せる。寄せられなかった項だけが extra に残る。
 * client の遷移関数と、server・DB・URL の入口が同じ関数を通す。normalizeQuery(normalizeQuery(x)) は normalizeQuery(x)
 */
export function normalizeQuery(query: LibraryQuery): LibraryQuery {
  const fields: Record<string, unknown> = {};
  const issues: string[] = [];
  for (const field of QUERY_FIELD_NAMES) {
    const parsed = QUERY_FIELDS[field].schema.safeParse(query[field]);
    if (parsed.success) fields[field] = parsed.data;
    else issues.push(...parsed.error.issues.map((issue) => issue.message));
  }
  if (issues.length > 0) throw new QueryNormalizationError(issues);
  const normalized = absorbExtra(fields as unknown as LibraryQuery);
  if (normalized === null) throw new QueryNormalizationError([OVERSIZED_EXTRA_MESSAGE]);
  return normalized;
}

/** normalizeQuery が投げる唯一のエラー。欄の検証を通らない・正規化後の条件式が上限を超える、のどちらもこの型 */
export class QueryNormalizationError extends Error {
  readonly issues: readonly string[];

  constructor(issues: readonly string[]) {
    super(issues[0] ?? "検索条件を正規形にできません");
    this.name = "QueryNormalizationError";
    this.issues = issues;
  }
}

export type NormalizeQueryResult =
  | { ok: true; query: LibraryQuery }
  | { ok: false; message: string; issues: readonly string[] };

/** normalizeQuery を、例外ではなく結果で返す。client の遷移・保存の下書きはこちらで分岐する */
export function tryNormalizeQuery(query: LibraryQuery): NormalizeQueryResult {
  try {
    return { ok: true, query: normalizeQuery(query) };
  } catch (error) {
    if (error instanceof QueryNormalizationError) {
      return { ok: false, message: error.message, issues: error.issues };
    }
    throw error;
  }
}

/** 検証済みの欄を受け取り、extra を正規化して項を欄へ寄せる。正規化したあとの子が上限を超えるなら null */
function absorbExtra(query: LibraryQuery): LibraryQuery | null {
  let current = query;
  const kept: Condition[] = [];
  for (const term of extraParts(current.extra === null ? null : normalizeTree(current.extra))) {
    let absorbed: Absorbed = null;
    for (const field of QUERY_FIELD_NAMES) {
      absorbed = (QUERY_FIELDS[field] as QueryFieldDef<unknown>).absorb(current, term);
      if (absorbed !== null) break;
    }
    if (absorbed === null) kept.push(term);
    else if (absorbed !== "same") current = absorbed;
  }
  const extra: Condition | null =
    kept.length === 0 ? null : kept.length === 1 ? kept[0]! : { type: "and", children: kept };
  if (extra !== null && exceedsChildLimit(extra)) return null;
  return { ...current, extra };
}

// ── 木への写し・比べ方 ─────────────────────────────────────────

/** extra のルートの子。ルートが and ならその子、そうでなければ extra 自身 */
export function extraParts(extra: Condition | null): Condition[] {
  if (extra === null) return [];
  return extra.type === "and" ? extra.children : [extra];
}

/** 検索条件を評価用の木にする。選んだ値（グループ）は最後の子。extra は1つの子として足す */
export function queryToCondition(
  query: LibraryQuery,
  group?: { by: GroupBy; value: string },
): Condition {
  const children: Condition[] = QUERY_FIELD_NAMES.flatMap((field) =>
    (QUERY_FIELDS[field] as QueryFieldDef<unknown>).toConditions(query[field]),
  );
  if (group) children.push(groupPredicate(group.by, group.value));
  return children.length === 0 ? EMPTY_CONDITION : { type: "and", children };
}

/** 正規形どうしを欄ごとに比べる。変わった欄の名前を表の順に返す */
export function changedFields(saved: LibraryQuery, current: LibraryQuery): QueryField[] {
  return QUERY_FIELD_NAMES.filter(
    (field) => !(QUERY_FIELDS[field] as QueryFieldDef<unknown>).same(saved[field], current[field]),
  );
}

export function sameQuery(a: LibraryQuery, b: LibraryQuery): boolean {
  return changedFields(a, b).length === 0;
}

// ── 形の判定 ─────────────────────────────────────────────────

/** 空でない欄が1つだけのとき、その欄の名前。ほかは null（サイドバーのアイコン・ドロップ先の判定に使う） */
export function singleFieldOf(query: LibraryQuery): QueryField | null {
  const filled = QUERY_FIELD_NAMES.filter(
    (field) => !(QUERY_FIELDS[field] as QueryFieldDef<unknown>).isEmpty(query[field]),
  );
  return filled.length === 1 ? filled[0]! : null;
}

function onlyField(query: LibraryQuery, field: QueryField): boolean {
  return QUERY_FIELD_NAMES.every(
    (name) => name === field || (QUERY_FIELDS[name] as QueryFieldDef<unknown>).isEmpty(query[name]),
  );
}

/** お気に入りだけ（お気に入りの案内を出す） */
export function isBookmarkedOnlyQuery(query: LibraryQuery): boolean {
  return query.bookmarked === true && onlyField(query, "bookmarked");
}

/** エラーだけ（エラーの一括解除バナー・件数の赤い丸・要対応からの導線） */
export function isHasErrorOnlyQuery(query: LibraryQuery): boolean {
  return query.error === true && onlyField(query, "error");
}

/** 含むタグが1つ（タグそのもの）だけのとき、そのタグ（作品のドロップで付ける）。それ以外は null */
export function singleTagOfQuery(query: LibraryQuery): NormalizedTag | null {
  const { all, none } = query.tags;
  const only = all[0];
  if (all.length !== 1 || none.length !== 0 || only?.kind !== "tag") return null;
  return onlyField(query, "tags") ? only.tag : null;
}

/** お気に入りの切り替えで所属が変わりうる（欄か、extra の中に bookmarked がある） */
export function usesBookmarkedQuery(query: LibraryQuery): boolean {
  return query.bookmarked !== null || (query.extra !== null && usesBookmarked(query.extra));
}
