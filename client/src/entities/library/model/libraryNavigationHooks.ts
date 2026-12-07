// ライブラリのナビゲーションを読む側のフック。操作・遷移中・状態は別々の context で配るので、
// 使うものだけを購読できる（ADR-0041）。

import { useCallback, useContext, useMemo } from "react";
import { useAtomValue, useStore } from "jotai";
import { selectAtom } from "jotai/utils";
import type { GroupSortId, NormalizedTag, SortId } from "@mimimilli/shared";
import type { ResolvedLibraryView } from "../resolveLibraryView";
import {
  LibraryActionsContext,
  LibraryPendingContext,
  LibraryViewStateAtomContext,
} from "./libraryNavigationContext";
import type { LibraryViewState } from "./libraryViewState";

interface TagClickModifiers {
  ctrlKey: boolean;
  metaKey: boolean;
}

export interface LibraryActions {
  /** サイドバーからの入り直し。今の並びを捨て、チップと検索語を消す */
  openFolder: (folderId: string) => void;
  openGroupValue: (folderId: string, group: string) => void;
  /** 値一覧の値・パンくずの兄弟値。開いているスマートフォルダーの中で値を選ぶ */
  selectGroupValue: (group: string) => void;
  removeTag: (tag: NormalizedTag) => void;
  /** 追加ボタン・Ctrl+クリック用。今の一覧にチップを足す */
  addTag: (tag: NormalizedTag) => void;
  /** プレビュー・作品ページのタグ。主クリックは「すべて」＋そのタグ、Ctrl/Cmd+クリックは addTag */
  clickTag: (tag: NormalizedTag, modifiers: TagClickModifiers) => void;
  clearTags: () => void;
  searchInAll: () => void;
  /** 検索欄の入力。今の一覧で検索する */
  setSearchQuery: (q: string) => void;
  /** resolvedSort は今見えている並び。同じ並びを選んでも route を書かない */
  setSort: (sort: SortId, resolvedSort: SortId) => void;
  setGroupSort: (groupSort: GroupSortId) => void;
  /** グループの値の作品一覧から、そのスマートフォルダーの値一覧へ戻る */
  backToValueList: () => void;
  /** スマートフォルダー一覧を取り直す */
  refetchFolders: () => void;
}

export function useLibraryActions(): LibraryActions {
  const actions = useContext(LibraryActionsContext);
  if (actions === null) throw new Error("LibraryNavigationProvider が必要です");
  return actions;
}

/** 操作の途中（startTransition）か */
export function useLibraryPending(): boolean {
  return useContext(LibraryPendingContext);
}

function useViewStateAtom() {
  const stateAtom = useContext(LibraryViewStateAtomContext);
  if (stateAtom === null) throw new Error("LibraryNavigationProvider が必要です");
  return stateAtom;
}

/** 状態の全体 */
export function useLibraryViewState(): LibraryViewState {
  return useAtomValue(useViewStateAtom());
}

/** 状態の一部だけを読む。select と equals はモジュール直下で定義して渡す（描画ごとに atom を作り直さないため） */
export function useLibraryViewSelect<T>(
  select: (state: LibraryViewState) => T,
  equals?: (a: T, b: T) => boolean,
): T {
  const stateAtom = useViewStateAtom();
  const selected = useMemo(
    () => selectAtom(stateAtom, select, equals),
    [stateAtom, select, equals],
  );
  return useAtomValue(selected);
}

const selectView = (state: LibraryViewState): ResolvedLibraryView | null =>
  state.foldersStatus === "ready" ? state.view : null;
const selectFoldersReady = (state: LibraryViewState): boolean => state.foldersStatus === "ready";

/** 解決済みの view。一覧が揃うまで null */
export function useLibraryView(): ResolvedLibraryView | null {
  return useLibraryViewSelect(selectView);
}

export function useLibraryFoldersReady(): boolean {
  return useLibraryViewSelect(selectFoldersReady);
}

/** 操作の時点の view を読む関数。購読しないので、view の変化で描き直されない */
export function useGetLibraryView(): () => ResolvedLibraryView | null {
  const store = useStore();
  const stateAtom = useViewStateAtom();
  return useCallback(() => selectView(store.get(stateAtom)), [store, stateAtom]);
}
