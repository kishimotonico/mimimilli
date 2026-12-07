// 作品一覧の query key と、一覧の範囲を表すキー。作品一覧を決める項目は libraryRequest.ts の本文だけで列挙する。

import { hashKey, type QueryKey } from "@tanstack/react-query";
import { LIBRARY_QUERY_KEYS } from "../queryKeys";
import type { ResolvedLibraryView, WorksView } from "../resolveLibraryView";
import { workSelectionScopeKey } from "../workSelectionScope";
import { requestKeyPart, worksSelection } from "./libraryRequest";

/** 作品一覧の query key。seed は並びの一部なので本文に含まれる */
export function folderWorksKey(view: WorksView, searchQuery: string): QueryKey {
  return LIBRARY_QUERY_KEYS.works(requestKeyPart(worksSelection(view, searchQuery)));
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
