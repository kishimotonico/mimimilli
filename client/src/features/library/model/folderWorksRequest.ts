// スマートフォルダーの作品一覧の要求と query key。作品一覧を決める項目はここだけで列挙する。

import { hashKey, type QueryKey } from "@tanstack/react-query";
import { normalizeSearchQuery } from "@mimimilli/shared";
import type { SmartFolderWorksParams } from "../../../entities/smart-folder/api";
import { SMART_FOLDER_QUERY_KEYS } from "../../../entities/smart-folder/queryKeys";
import type { ResolvedLibraryView, WorksView } from "../../../entities/library/resolveLibraryView";
import { workSelectionScopeKey } from "../../../entities/library/workSelectionScope";

/** 作品一覧の要求。ページ以外は解決済みの値だけで決まる（今の並び・既定・seed の違いは結果の違い） */
export function folderWorksParams(
  view: WorksView,
  searchQuery: string,
): Omit<SmartFolderWorksParams, "page" | "limit"> {
  return {
    q: normalizeSearchQuery(searchQuery),
    tags: view.selectedTags,
    group: view.group,
    sort: view.sort,
    seed: view.seed,
  };
}

/** スマートフォルダーの作品一覧の query key。seed は並びの一部なのでキーに含める */
export function folderWorksKey(view: WorksView, searchQuery: string): QueryKey {
  return SMART_FOLDER_QUERY_KEYS.works(view.folder.id, folderWorksParams(view, searchQuery));
}

/** グループの値を指定した作品一覧の query key か。グループ分けが変わると、その値は意味を失う */
export function isGroupedWorksKey(queryKey: QueryKey): boolean {
  const params = queryKey[2] as Pick<SmartFolderWorksParams, "group"> | undefined;
  return params?.group != null;
}

/** 表示している一覧の、作品の選択が属する範囲のキー。Ctrl/Cmd+A の取得と登録解除の後始末は、これが変わったら捨てる */
export function viewSelectionScopeKey(view: ResolvedLibraryView): string {
  return workSelectionScopeKey({
    folderId: view.folder.id,
    groupBy: view.groupBy,
    group: view.kind === "works" ? view.group : null,
    selectedTags: view.selectedTags,
    q: view.q,
  });
}

/** 検索語を除く、表示している一覧の範囲のキー。検索語のデバウンスは、これが同じ間の打鍵にだけ効かせる */
export function viewListScopeKey(view: ResolvedLibraryView): string {
  return workSelectionScopeKey({
    folderId: view.folder.id,
    groupBy: view.groupBy,
    group: view.kind === "works" ? view.group : null,
    selectedTags: view.selectedTags,
    q: "",
  });
}

/** 作品一覧の描画結果（グリッド・リスト・エラー境界）を再マウントすべきタイミングを表すキー。
 *  取得するクエリが変わるときだけ変わる */
export function folderWorksResetKey(view: WorksView, searchQuery: string): string {
  return hashKey(folderWorksKey(view, searchQuery));
}
