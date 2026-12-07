// 画面の状態（定義の検索条件・チップ・検索語・選んだ値）から、作品一覧・値一覧へ送る本文を作る。
// 本文は正規形にそろえる。同じ検索条件が並びの違いでキャッシュを分けないようにする。
import {
  parseKeyword,
  tryNormalizeQuery,
  type GroupBy,
  type LibraryQuery,
  type NormalizedTag,
  type NormalizeQueryResult,
} from "@mimimilli/shared";
import type { LibraryGroupsRequest, LibrarySelection } from "../api";
import type { WorksView } from "../resolveLibraryView";

export interface ViewQueryScope {
  /** 開いている定義の検索条件 */
  query: LibraryQuery;
  /** 今の絞り込みのタグ（チップ） */
  selectedTags: readonly NormalizedTag[];
  /** トップバーの検索語。語ごとの AND（`"…"` で囲むと空白を含む1語） */
  q: string;
}

/** 定義の検索条件に、チップのタグと検索語の語を足して正規形にする。組めない組み合わせは理由つきで失敗する */
export function viewQuery({ query, selectedTags, q }: ViewQueryScope): NormalizeQueryResult {
  const terms = parseKeyword(q);
  return tryNormalizeQuery({
    ...query,
    tags: {
      all: [...query.tags.all, ...selectedTags.map((tag) => ({ kind: "tag" as const, tag }))],
      none: query.tags.none,
    },
    keyword: terms.length === 0 ? query.keyword : [...(query.keyword ?? []), ...terms],
  });
}

/** 本文にできた検索条件、または本文にできない理由。理由は一覧のエラーとして出す */
export type RequestPart<T> = { ok: true; value: T } | { ok: false; message: string };

function groupOf(by: GroupBy | null, value: string | null): LibrarySelection["group"] {
  return by !== null && value !== null ? { by, value } : undefined;
}

/** 作品一覧・作品ID一覧の本文（ページを除く）。解決済みの並びと seed をそのまま送る */
export function worksSelection(
  view: WorksView,
  searchQuery: string,
): RequestPart<LibrarySelection> {
  const result = viewQuery({
    query: view.folder.query,
    selectedTags: view.selectedTags,
    q: searchQuery,
  });
  if (!result.ok) return { ok: false, message: result.message };
  const group = groupOf(view.groupBy, view.group);
  return {
    ok: true,
    value: {
      query: result.query,
      ...(group ? { group } : {}),
      sort: view.sort,
      ...(view.seed !== undefined ? { seed: view.seed } : {}),
    },
  };
}

/** 値一覧の本文。値を選んだあとの作品一覧の母集団で数えるときは group を渡す */
export function groupsRequest(
  scope: ViewQueryScope & { group: { by: GroupBy; value: string } | null },
  groupBy: GroupBy,
  groupSort: LibraryGroupsRequest["groupSort"],
): RequestPart<LibraryGroupsRequest> {
  const result = viewQuery(scope);
  if (!result.ok) return { ok: false, message: result.message };
  return {
    ok: true,
    value: {
      query: result.query,
      ...(scope.group ? { group: scope.group } : {}),
      groupBy,
      groupSort,
    },
  };
}

/** query key に使う部分。本文にできないときは理由そのもの（同じ理由なら同じキー） */
export function requestKeyPart<T extends object>(part: RequestPart<T>): object {
  return part.ok ? part.value : { invalid: part.message };
}

/** queryFn の中で本文を取り出す。本文にできないときは理由を投げる（一覧のエラーとして出る） */
export function requireRequest<T>(part: RequestPart<T>): T {
  if (!part.ok) throw new Error(part.message);
  return part.value;
}
