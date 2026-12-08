// URL とスマートフォルダーの定義の突き合わせ（ADR-0041）。画面・クエリ・パンくず・遷移は
// この結果だけを読む。

import {
  ALL_SMART_FOLDER_ID,
  changedFields,
  type GroupBy,
  type GroupSortId,
  type LibraryQuery,
  type QueryField,
  type SmartFolder,
  type SortId,
} from "@mimimilli/shared";
import type { LibraryRoute } from "../navigation/model/appRoute";

/** 一覧の見え方を決める route の項目。作品の選択は含まない */
export type LibraryViewRoute = Pick<
  LibraryRoute,
  "folderId" | "group" | "query" | "sort" | "carriedSort" | "groupSort" | "seed"
>;

interface ResolvedBase {
  folder: SmartFolder;
  /** route が持っている、引き継いだ並び */
  carriedSort: SortId;
  /** 今の検索条件（route の検索条件 → 定義の検索条件）。作品一覧・値一覧の本文になる */
  query: LibraryQuery;
  /** 定義の検索条件から変わっている欄 */
  changed: QueryField[];
  /** 定義の検索条件から変わっているか */
  modified: boolean;
  /** route が検索条件を持つが、定義の検索条件と同じ（補正で null に戻す） */
  queryRedundant: boolean;
}

export type ResolvedLibraryView =
  | (ResolvedBase & {
      kind: "works";
      group: string | null;
      groupBy: GroupBy | null;
      /** グループ分けのある行の解決済みの値の並び。値を選んだあとの兄弟値の一覧が使う */
      groupSort: GroupSortId | null;
      /** 解決済みの並び（固定 → このページで選んだ並び → 既定 → 引き継いだ並び） */
      sort: SortId;
      /** 並びが固定されている（変えられず、次のビューへ渡さない） */
      sortFixed: boolean;
      /** このページで、既定と違う並びを選んでいる（引き継いだ並びは含まない） */
      sortDeviates: boolean;
      /** 「このソートを既定にする」を出すか */
      canSaveSortAsDefault: boolean;
      /** サーバーに渡す seed。random のときだけ持つ */
      seed: number | undefined;
      /** 次のビューへ渡す並び */
      carryOut: SortId;
      breadcrumb: string[];
    })
  | (ResolvedBase & {
      kind: "value-list";
      groupBy: GroupBy;
      /** 解決済みの値の並び（今の並び → フォルダーの既定） */
      groupSort: GroupSortId;
      /** 今の並びが既定から外れているか（「このソートを既定にする」を出すか） */
      groupSortDeviates: boolean;
      /** 次のビューへ渡す並び（値一覧は作品の並びを持たないので、引き継いだ並びのまま） */
      carryOut: SortId;
      breadcrumb: string[];
    });

export type WorksView = Extract<ResolvedLibraryView, { kind: "works" }>;

/** 検索条件を、画面の下書きの検索条件に差し替えた view。保存の下書き・操作の判定（saveOps・savedQueryOf・defaultName）を、適用前の下書きにも当てるために使う */
export function withDraftQuery<V extends ResolvedLibraryView>(view: V, query: LibraryQuery): V {
  const changed = changedFields(view.folder.query, query);
  return { ...view, query, changed, modified: changed.length > 0, queryRedundant: false };
}

/** グループ分けを持つ行の、グループ分けと値の並び（今の並び → 行の既定）。グループ分けの無い行は null */
export function folderGrouping(
  folder: SmartFolder,
  currentGroupSort: GroupSortId | null = null,
): { groupBy: GroupBy; groupSort: GroupSortId } | null {
  if (folder.groupBy === null || folder.groupSort === null) return null;
  return { groupBy: folder.groupBy, groupSort: currentGroupSort ?? folder.groupSort };
}

/** 値一覧か作品一覧か。値を選ぶ前のグループ分けが値一覧。選んだ行に要る値だけを確かめる */
export function resolveLibraryView(
  library: LibraryViewRoute,
  folders: readonly SmartFolder[],
): ResolvedLibraryView {
  const all = folders.find((item) => item.id === ALL_SMART_FOLDER_ID);
  const folder = folders.find((item) => item.id === library.folderId) ?? all;
  if (!folder) throw new Error("「すべて」の行がありません");

  const query = library.query ?? folder.query;
  const changed = library.query === null ? [] : changedFields(folder.query, library.query);
  const queryFields = {
    query,
    changed,
    modified: changed.length > 0,
    queryRedundant: library.query !== null && changed.length === 0,
  };
  const groupBy = folder.groupBy;
  const grouping = folderGrouping(folder, library.groupSort);
  if (grouping !== null && library.group === null) {
    return {
      folder,
      kind: "value-list",
      carriedSort: library.carriedSort,
      ...queryFields,
      groupBy: grouping.groupBy,
      groupSort: grouping.groupSort,
      groupSortDeviates: library.groupSort !== null && library.groupSort !== folder.groupSort,
      carryOut: library.carriedSort,
      breadcrumb: [folder.name],
    };
  }

  const sortFixed = folder.sort?.fixed ?? false;
  const sort = folder.sort?.fixed
    ? folder.sort.id
    : (library.sort ?? folder.sort?.id ?? library.carriedSort);
  const sortDeviates = !sortFixed && library.sort !== null && library.sort !== folder.sort?.id;

  const group = groupBy === null ? null : library.group;
  return {
    folder,
    kind: "works",
    carriedSort: library.carriedSort,
    ...queryFields,
    group,
    groupBy,
    groupSort: grouping?.groupSort ?? null,
    sort,
    sortFixed,
    sortDeviates,
    canSaveSortAsDefault: !sortFixed && (folder.sort === null || sortDeviates),
    carryOut: sortFixed ? library.carriedSort : sort,
    seed: sort === "random" ? library.seed : undefined,
    breadcrumb: group === null ? [folder.name] : [folder.name, group],
  };
}
