import type { ReactNode } from "react";
import type { WorkIdsResponse, WorkListItem } from "@mimimilli/shared";

/** 表示中の一覧の全件の作品IDと、そのうちお気に入りの作品ID */
export interface WorkIdsSource {
  /** 取り直しが済んだ結果。無効の間・取得中（無効化のあとの古い結果を含む）は undefined */
  data: WorkIdsResponse | undefined;
  /** 呼んだ時点の全件を取り直して返す */
  fetchAll: () => Promise<WorkIdsResponse>;
}

/** 次ページ読み込み関連 */
export interface WorkResultsPagination {
  hasNextPage?: boolean;
  worksTotal?: number;
  isFetchingNextPage?: boolean;
  onLoadMore?: () => void;
}

/** 一覧の背景の右クリックメニューの中身を作るための、一覧側の操作 */
export interface WorkBackgroundMenuContext {
  hasWorks: boolean;
  onSelectAll: () => void;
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
  works: WorkListItem[];
  /** 一覧に入る作品の集合を表すキー。Ctrl/Cmd+A の取得中にこれが変わったら結果を捨てる */
  selectionScopeKey: string;
  /** 検索・グループ・ソート・タグ変更を検知してスクロール位置をリセットする key */
  worksQueryKey: string;
  /** 遷移中は直前の一覧を薄く表示する。 */
  isPending?: boolean;
  /** 画面下張り付きの再生バーが表示中か（末尾余白の確保に使う） */
  dockedBarActive?: boolean;
  pagination: WorkResultsPagination;
  /** 0件のときに一覧の代わりに出す内容 */
  emptyState: ReactNode;
  backgroundMenuItems: (context: WorkBackgroundMenuContext) => ReactNode;
  /** 未読み込みの分を含む全件の作品ID。全選択と、右クリックメニューのお気に入りの判定に使う */
  workIds: WorkIdsSource;
  unregister: WorkUnregisterControl;
}
