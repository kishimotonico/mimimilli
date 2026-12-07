// 「＋タグ」の候補を作る純粋関数。入力・値一覧（groupBy: tag）の応答・prefix の定義から、行の並びを決める。
import {
  japaneseSortKey,
  normalizeTagPath,
  type GroupValueItem,
  type PathCount,
  type TagPrefix,
  type TagTerm,
} from "@mimimilli/shared";

/** 先頭に付けると NOT で足す印。全角のハイフンマイナスと長音も同じに読む */
const NOT_MARKS = new Set(["-", "－", "ー"]);

/** 空の入力で出す候補の上限（件数の多い順） */
const EMPTY_INPUT_LIMIT = 30;
const MATCH_LIMIT = 40;

export interface TagCandidateRow {
  term: TagTerm;
  /** タグの文字列の書き方（パターンは `cv/*`） */
  text: string;
  count: number;
  /** NOT で足す行 */
  not: boolean;
}

export const candidateKey = (row: TagCandidateRow): string =>
  `${row.not ? "none" : "all"}:${row.term.kind === "tag" ? `tag:${row.term.tag}` : `under:${row.term.path}`}`;

function underRow(entry: PathCount, not: boolean): TagCandidateRow[] {
  const path = normalizeTagPath(entry.path);
  return path === null
    ? []
    : [{ term: { kind: "under", path }, text: underText(entry.path), count: entry.count, not }];
}

function underText(path: string): string {
  return `${path}/*`;
}

/** 入力がパスか prefix のラベルに当たり、その下にタグが2つ以上あるパターン */
function patternRows(
  key: string,
  not: boolean,
  items: readonly GroupValueItem[],
  paths: readonly PathCount[],
  tagPrefixes: readonly TagPrefix[],
): TagCandidateRow[] {
  const stripped = key.replace(/\/+$/, "");
  if (stripped === "") return [];
  const labelPaths = tagPrefixes
    .filter((prefix) => japaneseSortKey(prefix.label) === stripped)
    .map((prefix) => prefix.prefix);
  return paths
    .filter((entry) => japaneseSortKey(entry.path) === stripped || labelPaths.includes(entry.path))
    .filter((entry) => items.filter((item) => item.value.startsWith(`${entry.path}/`)).length >= 2)
    .flatMap((entry) => underRow(entry, not));
}

function rowsFor(
  input: string,
  not: boolean,
  items: readonly GroupValueItem[],
  paths: readonly PathCount[],
  tagPrefixes: readonly TagPrefix[],
): TagCandidateRow[] {
  const key = japaneseSortKey(input.trim());
  const tags: TagCandidateRow[] = items
    .filter((item) => key === "" || item.sortKey.includes(key))
    .slice(0, key === "" ? EMPTY_INPUT_LIMIT : MATCH_LIMIT)
    .map((item) => ({
      term: { kind: "tag", tag: item.value } as TagTerm,
      text: item.value,
      count: item.count,
      not,
    }));
  return [...patternRows(key, not, items, paths, tagPrefixes), ...tags];
}

/** 入力に当たる候補の行。先頭の `-`・`－`・`ー` は NOT で、その後ろで引く。後ろが空なら候補は出さない。
 *  名前がその文字で始まるタグもあるので、NOT の行の下に、先頭を含めて引いた含むの行を続ける */
export function tagCandidates(
  input: string,
  items: readonly GroupValueItem[],
  paths: readonly PathCount[],
  tagPrefixes: readonly TagPrefix[],
): TagCandidateRow[] {
  const text = input.trimStart();
  const first = text.charAt(0);
  if (!NOT_MARKS.has(first)) return rowsFor(text, false, items, paths, tagPrefixes);
  const rest = text.slice(1).trim();
  if (rest === "") return [];
  return [
    ...rowsFor(rest, true, items, paths, tagPrefixes),
    ...rowsFor(text, false, items, paths, tagPrefixes),
  ];
}

/** タグ・パターンの親のパス。`cv/霧島レイ` は `cv`、パターン `cv/*`（path が cv）は `cv`、`/` の無い `ASMR` はその名前（配下のタグを出す） */
export function tagParentPath(term: TagTerm): string {
  const text = term.kind === "tag" ? term.tag : term.path;
  const slash = term.kind === "tag" ? text.lastIndexOf("/") : -1;
  return slash > 0 ? text.slice(0, slash) : text;
}

/** タグのチップのポップオーバーに出す、同じ prefix のほかのタグとパターン。自分は除く。パターンは先頭 */
export function samePrefixRows(
  term: TagTerm,
  items: readonly GroupValueItem[],
  paths: readonly PathCount[],
): TagCandidateRow[] {
  const parent = tagParentPath(term).toLowerCase();
  const own = candidateKey({ term, text: "", count: 0, not: false });
  const siblings = items.filter((item) => item.value.toLowerCase().startsWith(`${parent}/`));
  const rows: TagCandidateRow[] = siblings.map((item) => ({
    term: { kind: "tag", tag: item.value } as TagTerm,
    text: item.value,
    count: item.count,
    not: false,
  }));
  const pattern = paths.find((entry) => entry.path.toLowerCase() === parent);
  if (pattern !== undefined && siblings.length >= 2) rows.unshift(...underRow(pattern, false));
  return rows.filter((row) => candidateKey(row) !== own);
}
