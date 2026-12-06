import { normalizeSearchQuery, type GroupBy, type NormalizedTag } from "@mimimilli/shared";

/** 作品の選択が属する一覧の範囲。複数選択の寿命、Ctrl/Cmd+A の取得、登録解除の後始末は、これが変わったら捨てる。
 *  並び（ソート・seed）と表示（リスト・グリッド）では一覧に入る作品の集合が変わらないので含めない */
interface WorkSelectionScope {
  folderId: string;
  group: string | null;
  selectedTags: readonly NormalizedTag[];
  q: string;
  /** スマートフォルダーのグループ分け。route の範囲は持たない（別クライアントでの変更は、normalizeLibraryFolder が route の groupByKey と比べて保持した選択を捨てる） */
  groupBy?: GroupBy | null;
}

export function workSelectionScopeKey(scope: WorkSelectionScope): string {
  return JSON.stringify([
    scope.folderId,
    scope.groupBy ?? null,
    scope.group,
    scope.selectedTags,
    normalizeSearchQuery(scope.q),
  ]);
}
