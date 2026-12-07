import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";
import { useAtomValue } from "jotai";
import type { LibraryQuery } from "@mimimilli/shared";
import {
  MotionPopoverRoot,
  PopoverPopup,
  useMotionPopover,
} from "../../../../shared/ui/popover/MotionPopover";
import { useLatest } from "../../../../shared/lib/useLatest";
import { historyApplyCountAtom } from "../../../navigation/model/appRouteStore";
import { useLibraryActions } from "../../model/libraryNavigationHooks";
import {
  RECENT_FIELDS,
  readRecentValues,
  recordRecentValue,
  type RecentField,
} from "../../recentValues";
import { QUERY_FIELD_EDITORS, type EditableField } from "./index";
import type { ApplyResult, EditorProps } from "./types";

const isRecentField = (field: EditableField): field is RecentField =>
  (RECENT_FIELDS as readonly string[]).includes(field);

interface ChipEditorState {
  open: boolean;
  /** チップの本文（Chip の trigger）に渡す */
  trigger: { id: string; onClick: () => void };
  /** チップのそばに置くポップオーバー */
  popup: ReactNode;
  /** 下書きを効かせず・記録せずに閉じる。開いているチップの × で外すときに使う（外すのは1手だけにする） */
  abandon: () => void;
}

/**
 * チップを押すと開く、その欄の値だけを直すポップオーバー（ChipEditor）。
 * 履歴は開いてから閉じるまでで1つ（最初に効かせたときに push、2回目から replace）。効かせても検索条件が変わらなければ数えない。
 * 閉じるときは、打ちかけの下書きを効かせ（通らなければ捨てる）、効かせた値を「最近使った値」に記録する。
 * 閉じずに外れるとき（チップごと消える・画面を離れる）は、効かせた値だけを記録する。履歴の戻る・進むで検索条件が替わったら、
 * 何も効かせず記録もせずに閉じる（戻った先の履歴を上書きしないため）。
 */
export function useChipEditor(field: EditableField, query: LibraryQuery): ChipEditorState {
  const actions = useLibraryActions();
  const triggerId = useId();
  const [open, setOpen] = useState(false);
  const [recent, setRecent] = useState<readonly unknown[]>([]);
  const session = useRef<{ changes: number; last: unknown }>({ changes: 0, last: null });
  const flush = useRef<(() => void) | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const openRef = useRef(false);
  /** 開いているチップ自身の × を押している間（押してから click まで）。この間に起きる確定（入力の blur・閉じる）は、下書きを効かせない */
  const removing = useRef(false);
  const historyApplies = useAtomValue(historyApplyCountAtom);
  const openedAt = useRef(historyApplies);
  const latestApplies = useLatest(historyApplies);

  const apply = useCallback(
    (next: LibraryQuery[EditableField]): ApplyResult => {
      // 閉じたあとに遅れて来る確定（外れる入力の blur など）は効かせない
      if (!openRef.current || removing.current) return { ok: false, message: "閉じています" };
      const result = actions.editField(
        field,
        next as never,
        session.current.changes === 0 ? "push" : "replace",
      );
      if (!result.ok) return result;
      if (result.changed) session.current.changes += 1;
      if (next !== null) session.current.last = next;
      return { ok: true };
    },
    [actions, field],
  );

  const onFlush = useCallback((next: (() => void) | null) => {
    flush.current = next;
  }, []);

  const record = () => {
    const { last } = session.current;
    if (last !== null && isRecentField(field)) recordRecentValue(field, last as never);
    session.current.last = null;
  };
  const finish = () => {
    if (!removing.current) flush.current?.();
    record();
    openRef.current = false;
    setOpen(false);
  };
  const abandon = () => {
    flush.current = null;
    session.current.last = null;
    openRef.current = false;
    setOpen(false);
  };
  const begin = () => {
    openedAt.current = latestApplies.current;
    openRef.current = true;
    session.current = { changes: 0, last: null };
    setRecent(isRecentField(field) ? readRecentValues(field) : []);
    setOpen(true);
  };

  // 自分の × を押し始めたら、click で外れるまで確定を止める。blur や外のクリックの判定が、押した時点で先に走る環境でも、
  // 下書きが効いてから外れる（履歴が2つ積まれる）ことがないように、押した時点の印で守る
  useEffect(() => {
    if (!open) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const release = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        removing.current = false;
      }, 0);
    };
    const press = (event: PointerEvent) => {
      const remove = (event.target as Element | null)?.closest?.(".mll-chip__x");
      const trigger = document.getElementById(triggerId);
      if (remove && trigger && remove.closest(".mll-chip")?.contains(trigger)) {
        removing.current = true;
        clearTimeout(timer);
        // click が来ない（離す前にほかへ動かした・取り消した）ときの保険
        timer = setTimeout(() => {
          removing.current = false;
        }, 1500);
      }
    };
    document.addEventListener("pointerdown", press, true);
    document.addEventListener("click", release, true);
    document.addEventListener("pointercancel", release, true);
    return () => {
      document.removeEventListener("pointerdown", press, true);
      document.removeEventListener("click", release, true);
      document.removeEventListener("pointercancel", release, true);
      clearTimeout(timer);
      removing.current = false;
    };
  }, [open, triggerId]);
  // 戻る・進むで検索条件が替わったら、開いたままにせず閉じる（flush も記録もしない）
  useEffect(() => {
    if (open && historyApplies !== openedAt.current) abandon();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 履歴の適用が数えられたときだけ見る
  }, [historyApplies]);
  // 閉じずに外れるとき（チップが消える・画面を離れる）。効かせた値だけを記録し、flush はしない
  const recordOnUnmount = useRef(record);
  recordOnUnmount.current = record;
  useEffect(
    () => () => {
      if (openRef.current) recordOnUnmount.current();
    },
    [],
  );

  const popover = useMotionPopover({
    // 開いているチップ自身の × は「外のクリック」にしない（下書きを効かせずに外すため、abandon が閉じる）
    onInteractOutside: (event) => {
      const remove = (event.target as Element | null)?.closest(".mll-chip__x");
      const trigger = document.getElementById(triggerId);
      if (remove && trigger && remove.closest(".mll-chip")?.contains(trigger)) {
        event.preventDefault();
      }
    },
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

  const Editor = QUERY_FIELD_EDITORS[field] as ComponentType<EditorProps<EditableField>>;
  const value = query[field];
  const popup = (
    <MotionPopoverRoot handle={popover}>
      <PopoverPopup
        ref={contentRef}
        className="w-max min-w-[220px] max-w-[380px]"
        aria-label={`${field}を直す`}
      >
        {value !== null && (
          <Editor
            value={value as never}
            recent={recent as never}
            apply={apply as never}
            onFlush={onFlush}
            close={() => popover.closeAndReturn()}
          />
        )}
      </PopoverPopup>
    </MotionPopoverRoot>
  );

  return {
    open,
    trigger: { id: triggerId, onClick: () => (open ? finish() : begin()) },
    popup,
    abandon,
  };
}
