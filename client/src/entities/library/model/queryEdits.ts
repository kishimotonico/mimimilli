// 検索条件を作り直す純粋関数。遷移関数と、遷移の前に理由を確かめる guard が同じ関数を使う。
// 結果は常に tryNormalizeQuery を通した正規形で、組めない組み合わせは理由つきで失敗する。
import {
  EMPTY_QUERY,
  changedFields,
  normalizeQuery,
  tryNormalizeQuery,
  type KeywordTerm,
  type LibraryQuery,
  type NormalizeQueryResult,
  type TagTerm,
} from "@mimimilli/shared";

export type TagSide = "all" | "none";
const otherSide = (side: TagSide): TagSide => (side === "all" ? "none" : "all");

export const termKey = (term: TagTerm): string =>
  term.kind === "tag" ? `tag:${term.tag}` : `under:${term.path}`;

/** 含む（all）か NOT（none）の側へタグ・パターンを入れる。同じ項は1か所にしか入らず、反対側にあれば移る。
 *  同じ側にすでにあれば何も変えない。extra の中の項は数えない。上限超えは失敗する */
export function placeTagTerm(
  current: LibraryQuery,
  term: TagTerm,
  side: TagSide,
): NormalizeQueryResult {
  const key = termKey(term);
  const here = current.tags[side];
  const other = otherSide(side);
  return tryNormalizeQuery({
    ...current,
    tags: {
      ...current.tags,
      [side]: here.some((item) => termKey(item) === key) ? here : [...here, term],
      [other]: current.tags[other].filter((item) => termKey(item) !== key),
    },
  });
}

/** from の位置を to に置き換える。置き換え先がすでに同じ側にあれば重ならず、反対側にあれば移る */
export function replaceTagTerm(
  current: LibraryQuery,
  from: { side: TagSide; term: TagTerm },
  to: TagTerm,
): NormalizeQueryResult {
  const fromKey = termKey(from.term);
  const toKey = termKey(to);
  const other = otherSide(from.side);
  const seen = new Set<string>();
  const replaced = current.tags[from.side]
    .map((item) => (termKey(item) === fromKey ? to : item))
    .filter((item) => !seen.has(termKey(item)) && seen.add(termKey(item)));
  return tryNormalizeQuery({
    ...current,
    tags: {
      ...current.tags,
      [from.side]: replaced,
      [other]: current.tags[other].filter((item) => termKey(item) !== toKey),
    },
  });
}

/** キーワードを置き換える。語が無ければ欄を外す */
export function withKeyword(
  current: LibraryQuery,
  terms: readonly KeywordTerm[],
): NormalizeQueryResult {
  return tryNormalizeQuery({ ...current, keyword: terms.length === 0 ? null : [...terms] });
}

/** 保存と違う条件だけ。タグは保存に無いタグだけ、条件式は違えば全部、ほかの欄は違う欄の値 */
export function changedQuery(saved: LibraryQuery, current: LibraryQuery): LibraryQuery {
  const changed = new Set(changedFields(saved, current));
  const only = (terms: readonly TagTerm[], savedTerms: readonly TagTerm[]) => {
    const known = new Set(savedTerms.map(termKey));
    return terms.filter((term) => !known.has(termKey(term)));
  };
  const next: LibraryQuery = { ...EMPTY_QUERY, tags: { all: [], none: [] } };
  if (changed.has("keyword")) next.keyword = current.keyword;
  if (changed.has("tags")) {
    next.tags = {
      all: only(current.tags.all, saved.tags.all),
      none: only(current.tags.none, saved.tags.none),
    };
  }
  if (changed.has("added")) next.added = current.added;
  if (changed.has("lastPlayed")) next.lastPlayed = current.lastPlayed;
  if (changed.has("duration")) next.duration = current.duration;
  if (changed.has("bookmarked")) next.bookmarked = current.bookmarked;
  if (changed.has("error")) next.error = current.error;
  if (changed.has("extra")) next.extra = current.extra;
  return normalizeQuery(next);
}
