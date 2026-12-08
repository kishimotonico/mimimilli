import type { GroupBy, LibraryQuery } from "@mimimilli/shared";

/** 作品の選択が属する一覧の範囲。複数選択の寿命、Ctrl/Cmd+A の取得、登録解除の後始末は、これが変わったら捨てる。
 *  並び（ソート・seed）と表示（リスト・グリッド）では一覧に入る作品の集合が変わらないので含めない */
interface ViewSelectionScope {
  folderId: string;
  group: string | null;
  /** 今の検索条件（正規形）。route が持つ値は null（保存どおり）のことがあり、その場合は null のまま比べる */
  query: LibraryQuery | null;
  /** スマートフォルダーのグループ分け。route の範囲は持たない（別クライアントでの変更は、normalizeLibraryFolder が route の groupByKey と比べて保持した選択を捨てる） */
  groupBy?: GroupBy | null;
}

/** 鍵は検索条件の構造の一致で決まる（正規形どうしの JSON）。route 側の null と、保存と同じ中身の検索条件は別の鍵になる */
export function viewSelectionScopeKey(scope: ViewSelectionScope): string {
  return JSON.stringify([scope.folderId, scope.groupBy ?? null, scope.group, scope.query]);
}
