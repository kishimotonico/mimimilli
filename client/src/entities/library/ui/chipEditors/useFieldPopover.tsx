import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useAtomValue } from "jotai";
import type { LibraryQuery } from "@mimimilli/shared";
import {
  MotionPopoverRoot,
  PopoverPopup,
  useMotionPopover,
} from "../../../../shared/ui/popover/MotionPopover";
import { useLatest } from "../../../../shared/lib/useLatest";
import { historyApplyCountAtom } from "../../../navigation/model/appRouteStore";
import {
  RECENT_FIELDS,
  readRecentValues,
  recordRecentValue,
  type RecentField,
} from "../../recentValues";
import type { ApplyResult } from "./types";

export const isRecentField = (field: keyof LibraryQuery): field is RecentField =>
  (RECENT_FIELDS as readonly string[]).includes(field);

/** ポップオーバーの中身へ渡すもの。EditorProps の apply・onFlush・close・recent と同じ意味 */
export interface FieldPopoverContent {
  recent: readonly unknown[];
  apply: (next: never) => ApplyResult;
  onFlush: (flush: (() => void) | null) => void;
  close: () => void;
}

interface FieldPopoverOptions {
  field: keyof LibraryQuery;
  /** 欄の値を効かせる。チップは route に、条件のモーダルは下書きに書く */
  commit: (next: never) => ApplyResult;
  /** 開くたびに呼ぶ（チップは履歴の数え直し） */
  onBegin?: () => void;
  /** 閉じたときに、効かせた値を「最近使った値」へ記録するか。条件のモーダルは「適用」で記録するので false */
  recordOnClose: boolean;
  /** 戻る・進むで検索条件が替わったら、何も効かせず閉じるか（route に書くチップだけ） */
  closeOnHistoryApply: boolean;
  /** 外のクリックとして扱わない要素（チップの ×）。引き金の id を受け取る */
  persistentElement?: (triggerId: string) => Element | null;
  render: (content: FieldPopoverContent) => ReactNode;
  label: string;
}

export interface FieldPopover {
  open: boolean;
  triggerId: string;
  /** 開いているポップオーバーの中身の id（引き金の aria-controls） */
  contentId: string | undefined;
  /** トリガーを押したとき。開いていれば閉じる（確定して）、閉じていれば開く */
  toggle: () => void;
  /** 下書きを効かせず・記録せずに閉じる */
  abandon: () => void;
  popup: ReactNode;
}

/**
 * 欄の値だけを直すポップオーバーの殻（開閉・フォーカス・閉じるときの確定・記録）。引き金（チップ・値のボタン）と、
 * 値を効かせる先（route・下書き）は呼び出し側が決める。
 * 閉じるときは、打ちかけの下書きを効かせ（通らなければ捨てる）、効かせた値を記録する（recordOnClose のとき）。
 * 閉じずに外れるとき（引き金ごと消える・画面を離れる）は、効かせた値だけを記録する。
 */
export function useFieldPopover({
  field,
  commit,
  onBegin,
  recordOnClose,
  closeOnHistoryApply,
  persistentElement,
  render,
  label,
}: FieldPopoverOptions): FieldPopover {
  const triggerId = useId();
  const [open, setOpen] = useState(false);
  const [recent, setRecent] = useState<readonly unknown[]>([]);
  const last = useRef<unknown>(null);
  const flush = useRef<(() => void) | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const openRef = useRef(false);
  const historyApplies = useAtomValue(historyApplyCountAtom);
  const openedAt = useRef(historyApplies);
  const latestApplies = useLatest(historyApplies);
  const latestCommit = useLatest(commit);

  const apply = useCallback(
    (next: never): ApplyResult => {
      // 閉じたあとに遅れて来る確定（外れる入力の blur など）は効かせない
      if (!openRef.current) return { ok: false, message: "閉じています" };
      const result = latestCommit.current(next);
      if (result.ok && next !== null) last.current = next;
      return result;
    },
    [latestCommit],
  );

  const onFlush = useCallback((next: (() => void) | null) => {
    flush.current = next;
  }, []);

  const record = () => {
    if (last.current !== null && recordOnClose && isRecentField(field)) {
      recordRecentValue(field, last.current as never);
    }
    last.current = null;
  };
  const finish = () => {
    flush.current?.();
    record();
    openRef.current = false;
    setOpen(false);
  };
  const abandon = () => {
    flush.current = null;
    last.current = null;
    openRef.current = false;
    setOpen(false);
  };
  const begin = () => {
    openedAt.current = latestApplies.current;
    openRef.current = true;
    last.current = null;
    onBegin?.();
    setRecent(isRecentField(field) ? readRecentValues(field) : []);
    setOpen(true);
  };

  // 戻る・進むで検索条件が替わったら、開いたままにせず閉じる（flush も記録もしない）
  useEffect(() => {
    if (closeOnHistoryApply && open && historyApplies !== openedAt.current) abandon();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 履歴の適用が数えられたときだけ見る
  }, [historyApplies]);
  // 閉じずに外れるとき。効かせた値だけを記録し、flush はしない
  const recordOnUnmount = useRef(record);
  recordOnUnmount.current = record;
  useEffect(
    () => () => {
      if (openRef.current) recordOnUnmount.current();
    },
    [],
  );

  const popover = useMotionPopover({
    persistentElements: persistentElement ? [() => persistentElement(triggerId)] : undefined,
    open,
    ids: { trigger: triggerId },
    positioning: { placement: "bottom-start" },
    initialFocusEl: () =>
      // 選択肢は、選ばれている行の入力へ（先頭の行に移すと、その行が選ばれてしまう）
      contentRef.current?.querySelector<HTMLElement>(
        ".mll-choice__row.is-selected [data-choice-input], .mll-choice__row.is-selected .mll-choice__radio",
      ) ??
      contentRef.current?.querySelector<HTMLElement>("input, .mll-ce__flag") ??
      null,
    onOpenChange: ({ open: next }) => {
      if (!next) finish();
    },
  });

  const popup = (
    <MotionPopoverRoot handle={popover}>
      <PopoverPopup
        ref={contentRef}
        className="w-max min-w-[220px] max-w-[380px]"
        aria-label={label}
      >
        {render({ recent, apply, onFlush, close: () => popover.closeAndReturn() })}
      </PopoverPopup>
    </MotionPopoverRoot>
  );

  return {
    open,
    triggerId,
    contentId: popover.contentId,
    toggle: () => (open ? finish() : begin()),
    abandon,
    popup,
  };
}
