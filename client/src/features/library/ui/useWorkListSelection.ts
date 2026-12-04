import { useCallback, useEffect, useMemo, type RefObject } from "react";
import type { WorkListItem } from "@mimimilli/shared";
import { useLatest } from "../../../shared/lib/useLatest";
import type { WorkIdsSource } from "../model/useLibraryQueries";
import {
  useReconcileWorkSelection,
  useWorkSelection,
  type WorkSelectionNav,
} from "../model/useWorkSelection";

/** 作品の行・タイルをクリックしたときに効いていた修飾キー */
export interface WorkSelectModifiers {
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
}

/** 作品グリッド・作品リスト共通の、クリックと矢印キーによる選択の操作。
 *  workIds は未読み込みの分を含む全件で、Ctrl/Cmd+A と、選択と一覧の積に使う */
export function useWorkListSelection(
  nav: WorkSelectionNav,
  works: readonly WorkListItem[],
  workIds?: WorkIdsSource,
) {
  const { selection, count, selectOnly, toggle, extendTo, selectAll, clear, replace } =
    useWorkSelection(nav);
  const order = useMemo(() => works.map((work) => work.id), [works]);
  const orderRef = useLatest(order);
  const allIds = workIds?.ids;
  const knownIds = useMemo(() => (allIds ? new Set(allIds) : undefined), [allIds]);
  useReconcileWorkSelection({ selection, replace }, knownIds);
  const workIdsRef = useLatest(workIds);

  const onItemSelect = useCallback(
    (id: string, { ctrlKey, metaKey, shiftKey }: WorkSelectModifiers) => {
      if (shiftKey) extendTo(orderRef.current, id);
      else if (ctrlKey || metaKey) toggle(id);
      else selectOnly(id);
    },
    [extendTo, toggle, selectOnly, orderRef],
  );

  /** 矢印キーでカーソルが id へ移った。extend なら範囲選択、そうでなければ単一選択の移動 */
  const onCursorMove = useCallback(
    (id: string, extend: boolean) => {
      if (extend) extendTo(orderRef.current, id);
      else selectOnly(id);
    },
    [extendTo, selectOnly, orderRef],
  );

  /** 一覧のスクロール要素に付ける。フォーカスが一覧の中にあるときの Ctrl/Cmd+A で全件を選ぶ */
  const onListKeyDown = useCallback(
    (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "a" || !(event.ctrlKey || event.metaKey)) return;
      if (event.shiftKey || event.altKey || event.defaultPrevented) return;
      const source = workIdsRef.current;
      if (!source) return;
      event.preventDefault();
      void source.fetchAll().then(selectAll);
    },
    [workIdsRef, selectAll],
  );

  return { selection, count, clear, onItemSelect, onCursorMove, onListKeyDown };
}

/** 一覧のスクロール要素の keydown を受ける。フォーカスが一覧の中にあるときだけ届く */
export function useListKeyDownListener(
  ref: RefObject<HTMLElement | null>,
  handler: (event: KeyboardEvent) => void,
): void {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.addEventListener("keydown", handler);
    return () => el.removeEventListener("keydown", handler);
  }, [ref, handler]);
}
