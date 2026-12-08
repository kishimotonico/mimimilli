// 画面の状態（検索条件・選んだ値）から、作品一覧・値一覧へ送る本文を作る。
// 検索条件は route が正規形で持っているので、本文はそれをそのまま使う。同じ検索条件が並びの違いでキャッシュを分けない。
import type { GroupBy, LibraryQuery } from "@mimimilli/shared";
import type { LibraryGroupsRequest, LibrarySelection } from "../api";
import type { WorksView } from "../resolveLibraryView";

function groupOf(by: GroupBy | null, value: string | null): LibrarySelection["group"] {
  return by !== null && value !== null ? { by, value } : undefined;
}

/** 作品一覧・作品ID一覧の本文（ページを除く）。解決済みの並びと seed をそのまま送る */
export function worksSelection(view: WorksView): LibrarySelection {
  const group = groupOf(view.groupBy, view.group);
  return {
    query: view.query,
    ...(group ? { group } : {}),
    sort: view.sort,
    ...(view.seed !== undefined ? { seed: view.seed } : {}),
  };
}

/** 値一覧の本文。値を選んだあとの作品一覧の母集団で数えるときは group を渡す */
export function groupsRequest(
  scope: { query: LibraryQuery; group: { by: GroupBy; value: string } | null },
  groupBy: GroupBy,
  groupSort: LibraryGroupsRequest["groupSort"],
): LibraryGroupsRequest {
  return {
    query: scope.query,
    ...(scope.group ? { group: scope.group } : {}),
    groupBy,
    groupSort,
  };
}
