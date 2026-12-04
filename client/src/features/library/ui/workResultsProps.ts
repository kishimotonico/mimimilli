import type { WorkListItem } from "@mimimilli/shared";
import type { ReadyLibraryNavigation } from "../model/useLibraryNavigation";
import type { WorkIdsSource } from "../model/useLibraryQueries";

/** 次ページ読み込み関連 */
export interface WorkResultsPagination {
  hasNextPage?: boolean;
  worksTotal?: number;
  isFetchingNextPage?: boolean;
  onLoadMore?: () => void;
}

/** 0件時の空状態表示に必要な情報 */
export interface WorkResultsEmptyState {
  searchQuery: string;
  onClearSearch: () => void;
}

/** 登録解除の確認から後始末まで。リスト・グリッドの切り替えで作り直されないよう LibraryResultsPane が持つ */
export interface WorkUnregisterControl {
  /** 確認を出す。確認中・処理中なら何もしない */
  start: (ids: readonly string[]) => void;
  /** 確認中・処理中 */
  busy: boolean;
}

/** WorkGrid・WorkListPane共通のprops。表示形式（grid/list）だけが異なり、
 *  受け取る情報は同じであるため型を1つに揃える。 */
export interface WorkResultsProps {
  nav: ReadyLibraryNavigation;
  works: WorkListItem[];
  /** 検索・グループ・ソート・タグ変更を検知してスクロール位置をリセットする key */
  worksQueryKey: string;
  /** 遷移中は直前の一覧を薄く表示する。 */
  isPending?: boolean;
  /** 画面下張り付きの再生バーが表示中か（末尾余白の確保に使う） */
  dockedBarActive?: boolean;
  pagination: WorkResultsPagination;
  emptyState: WorkResultsEmptyState;
  /** 未読み込みの分を含む全件の作品ID。全選択と、右クリックメニューのお気に入りの判定に使う */
  workIds: WorkIdsSource;
  unregister: WorkUnregisterControl;
}
