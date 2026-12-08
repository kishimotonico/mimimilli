// 検索条件のキーワード欄の語。文字列との往復（parseKeyword / formatKeyword）と語の検証を持つ。
import { japaneseSortKey } from "./japaneseSortKey.ts";

/** 検索語の正規形（前後の空白を落とす）。空なら絞り込みに効かない */
export function normalizeSearchQuery(q: string | undefined): string {
  return q?.trim() ?? "";
}

export interface KeywordTerm {
  text: string;
  exclude: boolean;
}

const QUOTES = new Set(['"', "＂", "“", "”"]);
const EXCLUDE_MARKS = new Set(["-", "－", "ー"]);
const WHITESPACE = /\s/u;

/** 引用符を含む語は持てない */
export function hasQuote(text: string): boolean {
  return [...text].some((character) => QUOTES.has(character));
}

/**
 * 文字列を語の並びにする。空白（半角・全角）で区切り、引用符で囲むと空白を含む1語。
 * 語頭の `-`・`－`・`ー` は除外の印（引用符で囲んだ語の中は除く）。印だけの語・空の語は捨てる
 */
export function parseKeyword(input: string): KeywordTerm[] {
  const characters = [...input];
  const terms: KeywordTerm[] = [];
  let i = 0;
  while (i < characters.length) {
    if (WHITESPACE.test(characters[i]!)) {
      i++;
      continue;
    }
    let exclude = false;
    if (EXCLUDE_MARKS.has(characters[i]!)) {
      exclude = true;
      i++;
    }
    let text = "";
    if (i < characters.length && QUOTES.has(characters[i]!)) {
      i++;
      while (i < characters.length && !QUOTES.has(characters[i]!)) text += characters[i++];
      i++;
    } else {
      while (i < characters.length && !WHITESPACE.test(characters[i]!)) text += characters[i++];
    }
    if (text !== "") terms.push({ text, exclude });
  }
  return terms;
}

/** 語の並びを文字列にする。打った順のまま。除外は `-`、空白を含む語と、印で始まる含む語は `"…"` で囲む */
export function formatKeyword(terms: readonly KeywordTerm[]): string {
  return terms
    .map(({ text, exclude }) => {
      const quoted =
        WHITESPACE.test(text) || (!exclude && EXCLUDE_MARKS.has([...text][0] ?? ""))
          ? `"${text}"`
          : text;
      return exclude ? `-${quoted}` : quoted;
    })
    .join(" ");
}

/** 語の同一性（読みを畳んだキー）。同じキーの語は重複 */
export function keywordKey(text: string): string {
  return japaneseSortKey(text);
}
