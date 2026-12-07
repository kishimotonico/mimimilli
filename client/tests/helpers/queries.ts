import { EMPTY_QUERY, parseKeyword, type LibraryQuery, type TagTerm } from "@mimimilli/shared";
import { nt } from "./tag";

/** 含むタグだけの検索条件（route.query のテスト用） */
export function tagsQuery(tags: readonly string[], none: readonly string[] = []): LibraryQuery {
  const term = (tag: string): TagTerm => ({ kind: "tag", tag: nt(tag) });
  return { ...EMPTY_QUERY, tags: { all: tags.map(term), none: none.map(term) } };
}

/** キーワードだけの検索条件。語は parseKeyword で分ける */
export function keywordQuery(text: string): LibraryQuery {
  const keyword = parseKeyword(text);
  return { ...EMPTY_QUERY, keyword: keyword.length === 0 ? null : keyword };
}

export const tagTerm = (tag: string): TagTerm => ({ kind: "tag", tag: nt(tag) });

/** 検索条件にキーワードを足す（ほかの欄は保つ） */
export function withKeywordText(query: LibraryQuery, text: string): LibraryQuery {
  return { ...query, keyword: keywordQuery(text).keyword };
}

/** タグ・除外タグ・キーワード（打った文字列）から検索条件を作る。route.query のテスト用 */
export function queryOf(parts: {
  tags?: readonly string[];
  none?: readonly string[];
  q?: string;
}): LibraryQuery {
  const base = tagsQuery(parts.tags ?? [], parts.none ?? []);
  return parts.q === undefined ? base : withKeywordText(base, parts.q);
}
