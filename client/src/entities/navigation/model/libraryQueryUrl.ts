// 検索条件 LibraryQuery と URL のパラメーターの対応（ADR-0049）。書き出しは欄の順が固定。
// 読み込みは、読めないパラメーターを外して warn し、残りを libraryQuerySchema に通す。通らなければ保存どおり（null）に戻す。
import {
  EMPTY_QUERY,
  extraParts,
  formatKeyword,
  isEmptyQuery,
  libraryQuerySchema,
  parseKeyword,
  type LibraryQuery,
  type TagTerm,
} from "@mimimilli/shared";
import { getAllParams, getParam, type UrlParam } from "./urlParams";

/** 欄のパラメーター名（書く順）。none は欄ではなく、保存の条件を全部外した状態の印 */
export const QUERY_PARAM_KEYS = [
  "kw",
  "tag",
  "not",
  "added",
  "played",
  "len",
  "fav",
  "err",
  "ex",
  "none",
] as const;

type QueryParam = readonly [key: string, value: string | null];

const termText = (term: TagTerm): string => (term.kind === "tag" ? term.tag : `${term.path}/*`);

function dateCondText(
  value:
    | { kind: "within"; days: number }
    | { kind: "before"; days: number }
    | { kind: "range"; from: string | null; to: string | null },
): string {
  if (value.kind === "within") return `${value.days}d`;
  if (value.kind === "before") return `${value.days}d-before`;
  return `${value.from ?? ""}~${value.to ?? ""}`;
}

const flagText = (value: boolean) => (value ? "1" : "0");

/** 検索条件を欄ごとのパラメーターにする。空の検索条件は `none` だけ（保存と違う空の状態を表す） */
export function queryToParams(query: LibraryQuery): QueryParam[] {
  if (isEmptyQuery(query)) return [["none", null]];
  const params: QueryParam[] = [];
  if (query.keyword !== null) params.push(["kw", formatKeyword(query.keyword)]);
  for (const term of query.tags.all) params.push(["tag", termText(term)]);
  for (const term of query.tags.none) params.push(["not", termText(term)]);
  if (query.added !== null) {
    params.push([
      "added",
      query.added.kind === "year" ? query.added.year : dateCondText(query.added),
    ]);
  }
  if (query.lastPlayed !== null) {
    const played = query.lastPlayed;
    params.push([
      "played",
      played.kind === "exists" ? "1" : played.kind === "missing" ? "0" : dateCondText(played),
    ]);
  }
  if (query.duration !== null) {
    params.push(["len", `${query.duration.minMin ?? ""}~${query.duration.maxMin ?? ""}`]);
  }
  if (query.bookmarked !== null) params.push(["fav", flagText(query.bookmarked)]);
  if (query.error !== null) params.push(["err", flagText(query.error)]);
  for (const part of extraParts(query.extra)) params.push(["ex", JSON.stringify(part)]);
  return params;
}

const DAYS = /^(\d+)d$/;
const DAYS_BEFORE = /^(\d+)d-before$/;
const YEAR = /^\d{4}$/;
const RANGE = /^(\d{4}-\d{2}-\d{2})?~(\d{4}-\d{2}-\d{2})?$/;
const MINUTES = /^(\d*)~(\d*)$/;

function dateCondOf(text: string): Record<string, unknown> | null {
  const within = DAYS.exec(text);
  if (within) return { kind: "within", days: Number(within[1]) };
  const before = DAYS_BEFORE.exec(text);
  if (before) return { kind: "before", days: Number(before[1]) };
  const range = RANGE.exec(text);
  if (range) return { kind: "range", from: range[1] ?? null, to: range[2] ?? null };
  return null;
}

const tagTermOf = (text: string): Record<string, unknown> =>
  text.endsWith("/*") ? { kind: "under", path: text.slice(0, -2) } : { kind: "tag", tag: text };

function flagOf(text: string): boolean | null {
  return text === "1" ? true : text === "0" ? false : null;
}

export interface ParsedQuery {
  /** 欄のパラメーターが1つも無ければ null（保存どおり） */
  query: LibraryQuery | null;
  warnings: string[];
}

/** URL のパラメーターから検索条件を読む。読めない欄は外して warn、検証を通らなければ全部外して null */
export function paramsToQuery(params: readonly UrlParam[]): ParsedQuery {
  const warnings: string[] = [];
  const present = QUERY_PARAM_KEYS.some((key) => params.some(([name]) => name === key));
  if (!present) return { query: null, warnings };

  for (const key of ["kw", "added", "played", "len", "fav", "err"]) {
    const count = getAllParams(params, key).length;
    if (count > 1)
      warnings.push(`重なった検索条件のパラメーターの2つ目以降を捨てました: ${key}（${count}個）`);
  }
  const reject = (key: string, value: string | null) =>
    warnings.push(`読めない検索条件のパラメーターを外しました: ${key}=${value ?? ""}`);
  const raw: Record<string, unknown> = {
    ...EMPTY_QUERY,
    tags: { all: [], none: [] },
  };

  const kw = getParam(params, "kw");
  if (kw !== null) {
    const terms = parseKeyword(kw);
    if (terms.length > 0) raw.keyword = terms;
    else reject("kw", kw);
  }
  raw.tags = {
    all: getAllParams(params, "tag").map(tagTermOf),
    none: getAllParams(params, "not").map(tagTermOf),
  };

  const added = getParam(params, "added");
  if (added !== null) {
    const value = YEAR.test(added) ? { kind: "year", year: added } : dateCondOf(added);
    if (value) raw.added = value;
    else reject("added", added);
  }

  const played = getParam(params, "played");
  if (played !== null) {
    const value =
      played === "1"
        ? { kind: "exists" }
        : played === "0"
          ? { kind: "missing" }
          : dateCondOf(played);
    if (value) raw.lastPlayed = value;
    else reject("played", played);
  }

  const len = getParam(params, "len");
  if (len !== null) {
    const match = MINUTES.exec(len);
    if (match && (match[1] !== "" || match[2] !== "")) {
      raw.duration = {
        minMin: match[1] === "" ? null : Number(match[1]),
        maxMin: match[2] === "" ? null : Number(match[2]),
      };
    } else reject("len", len);
  }

  for (const [key, field] of [
    ["fav", "bookmarked"],
    ["err", "error"],
  ] as const) {
    const text = getParam(params, key);
    if (text === null) continue;
    const flag = flagOf(text);
    if (flag === null) reject(key, text);
    else raw[field] = flag;
  }

  const children: unknown[] = [];
  for (const text of getAllParams(params, "ex")) {
    try {
      children.push(JSON.parse(text));
    } catch {
      reject("ex", text);
    }
  }
  if (children.length > 0) {
    raw.extra = children.length === 1 ? children[0] : { type: "and", children };
  }

  const parsed = libraryQuerySchema.safeParse(raw);
  if (!parsed.success) {
    warnings.push(
      `検索条件のパラメーターが検証を通らないため、保存どおりに戻しました: ${parsed.error.issues[0]?.message ?? ""}`,
    );
    return { query: null, warnings };
  }
  return { query: parsed.data, warnings };
}
