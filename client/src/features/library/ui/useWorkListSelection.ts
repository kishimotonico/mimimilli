import { useCallback, useEffect, useMemo, type RefObject } from "react";
import { CancelledError } from "@tanstack/react-query";
import type { WorkListItem } from "@mimimilli/shared";
import { useLatest } from "../../../shared/lib/useLatest";
import { useToast } from "../../../shared/ui/useToast";
import type { WorkIdsSource } from "../model/useLibraryQueries";
import { useReconcileWorkSelection, useWorkSelection } from "../model/useWorkSelection";

/** 作品の行・タイルをクリックしたときに効いていた修飾キー */
export interface WorkSelectModifiers {
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
}

/** 作品グリッド・作品リスト共通の、クリックと矢印キーによる選択の操作。
 *  workIds は未読み込みの分を含む全件で、Ctrl/Cmd+A と、選択と一覧の積に使う。
 *  listKey は一覧の条件を表すキーで、Ctrl/Cmd+A の取得中に変わったら結果を捨てる */
export function useWorkListSelection(
  works: readonly WorkListItem[],
  workIds: WorkIdsSource,
  listKey: string,
) {
  const { selection, count, selectOnly, toggle, extendTo, selectAll, clear } = useWorkSelection();
  const toast = useToast();
  const order = useMemo(() => works.map((work) => work.id), [works]);
  const orderRef = useLatest(order);
  const allIds = workIds.data?.ids;
  const knownIds = useMemo(() => (allIds ? new Set(allIds) : undefined), [allIds]);
  useReconcileWorkSelection(knownIds);
  const latest = useLatest({ workIds, listKey });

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

  /** 一覧のスクロール要素に付ける。フォーカスが一覧の中にあるときの Ctrl/Cmd+A で全件を選ぶ。
   *  カーソルとアンカーはフォーカス中の作品になる */
  const onListKeyDown = useCallback(
    (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "a" || !(event.ctrlKey || event.metaKey)) return;
      if (event.shiftKey || event.altKey || event.defaultPrevented) return;
      event.preventDefault();
      const focusedId =
        event.target instanceof Element
          ? (event.target.closest("[data-work-id]")?.getAttribute("data-work-id") ?? null)
          : null;
      const startedKey = latest.current.listKey;
      latest.current.workIds.fetchAll().then(
        ({ ids }) => {
          if (latest.current.listKey === startedKey) selectAll(ids, focusedId);
        },
        (error: unknown) => {
          if (!(error instanceof CancelledError)) toast.error("全件を選べませんでした");
        },
      );
    },
    [latest, selectAll, toast],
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
