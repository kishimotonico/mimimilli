import { useCallback, useMemo } from "react";
import type { WorkListItem } from "@mimimilli/shared";
import { useLatest } from "../../../shared/lib/useLatest";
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

/** 作品グリッド・作品リスト共通の、クリックと矢印キーによる選択の操作。 */
export function useWorkListSelection(nav: WorkSelectionNav, works: readonly WorkListItem[]) {
  const { selection, count, selectOnly, toggle, extendTo, clear, replace } = useWorkSelection(nav);
  const order = useMemo(() => works.map((work) => work.id), [works]);
  const knownIds = useMemo(() => new Set(order), [order]);
  const orderRef = useLatest(order);
  useReconcileWorkSelection({ selection, replace }, knownIds);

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

  return { selection, count, clear, onItemSelect, onCursorMove };
}
