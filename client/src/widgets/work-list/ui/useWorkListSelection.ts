import { useCallback, useEffect, useMemo, useRef } from "react";
import { CancelledError } from "@tanstack/react-query";
import type { WorkListItem } from "@mimimilli/shared";
import { useLatest } from "../../../shared/lib/useLatest";
import { MOBILE_MEDIA_QUERY, useMediaQuery } from "../../../shared/ui/useMediaQuery";
import { useToast } from "../../../shared/ui/useToast";
import type { WorkIdsSource } from "./workResultsProps";
import type { ListNavMoveOptions } from "../../../shared/ui/useListKeyboardNav";
import { useWorkSelection } from "../../../entities/library/model/useWorkSelection";

/** 作品の行・タイルをクリックしたときに効いていた修飾キー */
export interface WorkSelectModifiers {
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
}

interface WorkListSelectionOptions {
  works: readonly WorkListItem[];
  /** 未読み込みの分を含む全件。Ctrl/Cmd+A に使う */
  workIds: WorkIdsSource;
  /** 一覧に入る作品の集合を表すキー。Ctrl/Cmd+A の取得中に変わったら、結果を捨てる */
  scopeKey: string;
  /** 選択中の作品の登録解除を始める（Delete・Backspace） */
  onUnregister: (ids: readonly string[]) => void;
}

/** 作品グリッド・作品リスト共通の、クリックとキー入力による選択の操作 */
export function useWorkListSelection({
  works,
  workIds,
  scopeKey,
  onUnregister,
}: WorkListSelectionOptions) {
  const { selection, count, selectOnly, toggle, extendTo, selectAll, clear } = useWorkSelection();
  const toast = useToast();
  const isMobile = useMediaQuery(MOBILE_MEDIA_QUERY);
  const order = useMemo(() => works.map((work) => work.id), [works]);
  const orderRef = useLatest(order);
  const latest = useLatest({
    workIds,
    scopeKey,
    selectedIds: selection.ids,
    onUnregister: isMobile ? null : onUnregister,
  });

  // 全件の取得中に一覧を離れたら、結果で選択を作らない
  const mountedRef = useRef(false);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const onItemSelect = useCallback(
    (id: string, { ctrlKey, metaKey, shiftKey }: WorkSelectModifiers) => {
      if (shiftKey) extendTo(orderRef.current, id);
      else if (ctrlKey || metaKey) toggle(id);
      else selectOnly(id);
    },
    [extendTo, toggle, selectOnly, orderRef],
  );

  /** 矢印キーでフォーカスが work へ移った。Shift 付きなら範囲選択、そうでなければ単一選択の移動。
   *  useListKeyboardNav の onFocusItem へそのまま渡せるよう、参照は変わらない */
  const onFocusWork = useCallback(
    (work: WorkListItem, _index: number, { extend }: ListNavMoveOptions) => {
      if (extend) extendTo(orderRef.current, work.id);
      else selectOnly(work.id);
    },
    [extendTo, selectOnly, orderRef],
  );

  /** 表示中の一覧の全件を選ぶ。カーソルとアンカーは focusedId の作品になる */
  const selectAllWorks = useCallback(
    (focusedId: string | null) => {
      const startedKey = latest.current.scopeKey;
      latest.current.workIds.fetchAll().then(
        ({ ids }) => {
          if (mountedRef.current && latest.current.scopeKey === startedKey) {
            selectAll(ids, focusedId);
          }
        },
        (error: unknown) => {
          if (!(error instanceof CancelledError)) toast.error("全件を選べませんでした");
        },
      );
    },
    [latest, mountedRef, selectAll, toast],
  );

  /** 一覧のスクロール要素に付ける。フォーカスが一覧の中にあるときの Ctrl/Cmd+A で全件を選び、
   *  Delete・Backspace で選択中の作品の登録解除を始める（モバイル幅では受けない） */
  const onListKeyDown = useCallback(
    (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey) return;
      const modified = event.ctrlKey || event.metaKey;
      if (event.key.toLowerCase() === "a" && modified && !event.shiftKey) {
        event.preventDefault();
        const focusedId =
          event.target instanceof Element
            ? (event.target.closest("[data-work-id]")?.getAttribute("data-work-id") ?? null)
            : null;
        selectAllWorks(focusedId);
        return;
      }
      if ((event.key === "Delete" || event.key === "Backspace") && !modified) {
        const { selectedIds, onUnregister } = latest.current;
        if (!onUnregister || selectedIds.size === 0) return;
        event.preventDefault();
        onUnregister([...selectedIds]);
      }
    },
    [selectAllWorks, latest],
  );

  return { selection, count, clear, onItemSelect, onFocusWork, onListKeyDown, selectAllWorks };
}

/** 一覧のスクロール要素の keydown を受ける。フォーカスが一覧の中にあるときだけ届く */
export function useListKeyDownListener(
  el: HTMLElement | null,
  handler: (event: KeyboardEvent) => void,
): void {
  useEffect(() => {
    if (!el) return;
    el.addEventListener("keydown", handler);
    return () => el.removeEventListener("keydown", handler);
  }, [el, handler]);
}
