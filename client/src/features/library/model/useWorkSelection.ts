// 作品一覧の選択の React 側の口（ADR-0045）。状態と操作は workSelectionAtoms にあり、
// nav を持たない部品（右クリックメニュー・ドラッグ元）も useWorkSelection() で使える。

import { useEffect, useMemo } from "react";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import {
  clearWorkSelectionAtom,
  extendWorkSelectionAtom,
  moveWorkSelectionCursorAtom,
  reconcileWorkSelectionAtom,
  replaceWorkSelectionAtom,
  resetWorkSelectionAtom,
  selectAllWorkSelectionAtom,
  selectOnlyWorkAtom,
  toggleWorkSelectionAtom,
  workSelectionAtom,
  workSelectionStateAtom,
} from "./workSelectionAtoms";
import type { WorkSelection } from "./workSelection";

export interface WorkSelectionApi {
  selection: WorkSelection;
  /** 選択している作品の数 */
  count: number;
  /** 選択を丸ごと置き換える。1件なら `?work=` に載り、0件・2件以上なら外れる */
  replace: (next: WorkSelection) => void;
  /** 解除する（`?work=` も外す） */
  clear: () => void;
  /** ids を全部選ぶ。focusedId はフォーカス中の作品で、カーソルとアンカーにする */
  selectAll: (ids: readonly string[], focusedId?: string | null) => void;
  /** 作品を1件に選び直す（右ペインも開く） */
  selectOnly: (id: string) => void;
  toggle: (id: string) => void;
  /** アンカーから id までを order の並びで選び直す */
  extendTo: (order: readonly string[], id: string) => void;
  /** カーソルとアンカーを選択の中の id へ移す */
  moveCursorTo: (id: string) => void;
}

export function useWorkSelection(): WorkSelectionApi {
  const selection = useAtomValue(workSelectionAtom);
  const replace = useSetAtom(replaceWorkSelectionAtom);
  const clear = useSetAtom(clearWorkSelectionAtom);
  const selectAll = useSetAtom(selectAllWorkSelectionAtom);
  const selectOnly = useSetAtom(selectOnlyWorkAtom);
  const toggle = useSetAtom(toggleWorkSelectionAtom);
  const extendTo = useSetAtom(extendWorkSelectionAtom);
  const moveCursorTo = useSetAtom(moveWorkSelectionCursorAtom);
  return useMemo(
    () => ({
      selection,
      count: selection.ids.size,
      replace: (next) => replace(next),
      clear,
      selectAll,
      selectOnly,
      toggle,
      extendTo,
      moveCursorTo,
    }),
    [selection, replace, clear, selectAll, selectOnly, toggle, extendTo, moveCursorTo],
  );
}

/** 選択を、今も存在する作品との積にする。2件以上の選択だけが対象。knownIds が無い間は何もしない。
 *  LibraryViewBody が1度だけ呼ぶ（一覧が Suspense・エラー境界で描かれていない間も走らせる） */
export function useReconcileWorkSelection(knownIds: readonly string[] | undefined): void {
  const selection = useAtomValue(workSelectionAtom);
  const reconcile = useSetAtom(reconcileWorkSelectionAtom);
  const known = useMemo(() => (knownIds ? new Set(knownIds) : undefined), [knownIds]);
  useEffect(() => {
    if (known) reconcile(known);
  }, [selection, known, reconcile]);
}

/** LibraryViewBody が1度だけ呼ぶ。保持した状態が `?work=` と食い違えば解決済みへ直し（古い複数選択を
 *  復活させない）、key が変わったとき・ライブラリの一覧を離れたときに複数選択を捨てる。
 *  URL の `?work=` の単一選択はそのまま残る */
export function useWorkSelectionLifecycle(key: string): void {
  const resolved = useAtomValue(workSelectionAtom);
  const [state, setState] = useAtom(workSelectionStateAtom);
  const reset = useSetAtom(resetWorkSelectionAtom);

  useEffect(() => {
    if (resolved !== state) setState(resolved);
  }, [resolved, state, setState]);

  useEffect(() => {
    reset();
  }, [key, reset]);
  useEffect(() => reset, [reset]);
}
