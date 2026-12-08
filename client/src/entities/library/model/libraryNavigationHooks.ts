// ライブラリのナビゲーションを読む側のフック。操作・遷移中・状態は別々の context で配るので、
// 使うものだけを購読できる（ADR-0041）。

import { useCallback, useContext, useMemo } from "react";
import { useAtomValue, useStore } from "jotai";
import { selectAtom } from "jotai/utils";
import type {
  GroupSortId,
  KeywordTerm,
  LibraryQuery,
  NormalizedTag,
  QueryField,
  SortId,
  TagTerm,
} from "@mimimilli/shared";
import type { QueryChip } from "../queryChips";
import type { TagSide } from "./queryEdits";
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

/** editField の結果。changed は検索条件が実際に変わったか（同じ値を効かせても履歴は積まない） */
export type EditFieldResult = { ok: true; changed: boolean } | { ok: false; message: string };

export interface LibraryActions {
  /** サイドバーからの入り直し。このページで選んだ並びと足した検索条件を捨て、保存どおりで開く */
  openFolder: (folderId: string) => void;
  openGroupValue: (folderId: string, group: string) => void;
  /** 値一覧の値・選んだ値のチップの兄弟値。開いているスマートフォルダーの中で値を選ぶ */
  selectGroupValue: (group: string) => void;
  /** チップの × で、そのチップだけを外す（履歴を積む） */
  removeChip: (chip: QueryChip) => void;
  /** 「＋タグ」・追加ボタン・Ctrl+クリック用。今の検索条件の含む・NOT の側へ足す。反対側にあれば移る（履歴を積む） */
  placeTag: (term: TagTerm, side: TagSide) => void;
  /** タグのチップのポップオーバー。from の位置を to に置き換える。同じ側（含む・NOT）のまま（履歴を積む） */
  replaceTag: (from: { side: TagSide; term: TagTerm }, to: TagTerm) => void;
  /** パレットのパターン（`cv/*`）の Enter。「すべて」＋そのタグ・パターン（作品詳細のタグの主クリックと同じ入り方） */
  openTagTerm: (term: TagTerm) => void;
  /** パレットの「一覧を絞る」。今の一覧のキーワードを語で置き換える（履歴を1つ積む）。値一覧からは「すべて」を絞る。組めなければ理由を返し、何も変えない */
  narrowByKeyword: (terms: readonly KeywordTerm[]) => { ok: true } | { ok: false; message: string };
  /** プレビュー・作品ページのタグ。主クリックは「すべて」＋そのタグ、Ctrl/Cmd+クリックは placeTag */
  clickTag: (tag: NormalizedTag, modifiers: TagClickModifiers) => void;
  /** その欄だけを保存の値に戻す（履歴を積む）。0件の案内の「検索語を外す」「絞り込みを外す」が使う */
  restoreField: (field: QueryField) => void;
  /** チップのポップオーバーが、その欄の値だけを直す。null で欄を外す。shared の正規化に通らなければ理由を返し、何も変えない */
  editField: <K extends QueryField>(
    field: K,
    value: LibraryQuery[K],
    history: "push" | "replace",
  ) => EditFieldResult;
  /** 条件のモーダルの「適用」。下書きの検索条件を今の検索条件にする（履歴を1つ積む）。同じなら何もしない。通らなければ理由を返す */
  applyQuery: (query: LibraryQuery) => EditFieldResult;
  /** 条件と、今いるページのソート（作品一覧は作品のソート、値一覧は値のソート）を保存どおりに戻す（履歴を積む）。「戻す」が使う */
  resetQuery: () => void;
  searchInAll: () => void;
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

export function useLibraryViewStateAtom() {
  const stateAtom = useContext(LibraryViewStateAtomContext);
  if (stateAtom === null) throw new Error("LibraryNavigationProvider が必要です");
  return stateAtom;
}

/** 状態の全体 */
export function useLibraryViewState(): LibraryViewState {
  return useAtomValue(useLibraryViewStateAtom());
}

/** 状態の一部だけを読む。select と equals はモジュール直下で定義して渡す（描画ごとに atom を作り直さないため） */
export function useLibraryViewSelect<T>(
  select: (state: LibraryViewState) => T,
  equals?: (a: T, b: T) => boolean,
): T {
  const stateAtom = useLibraryViewStateAtom();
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
  const stateAtom = useLibraryViewStateAtom();
  return useCallback(() => selectView(store.get(stateAtom)), [store, stateAtom]);
}
