import { useCallback, useId, useRef, useState, type ComponentType, type ReactNode } from "react";
import type { LibraryQuery } from "@mimimilli/shared";
import {
  MotionPopoverRoot,
  PopoverPopup,
  useMotionPopover,
} from "../../../../shared/ui/popover/MotionPopover";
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
}

/**
 * チップを押すと開く、その欄の値だけを直すポップオーバー（ChipEditor）。
 * 履歴は開いてから閉じるまでで1つ（最初に効かせたときに push、2回目から replace）。効かせても検索条件が変わらなければ数えない。
 * 閉じるときは、打ちかけの下書きを効かせ（通らなければ捨てる）、効かせた値を「最近使った値」に記録する。
 */
export function useChipEditor(field: EditableField, query: LibraryQuery): ChipEditorState {
  const actions = useLibraryActions();
  const triggerId = useId();
  const [open, setOpen] = useState(false);
  const [recent, setRecent] = useState<readonly unknown[]>([]);
  const session = useRef<{ changes: number; last: unknown }>({ changes: 0, last: null });
  const flush = useRef<(() => void) | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);

  const apply = useCallback(
    (next: LibraryQuery[EditableField]): ApplyResult => {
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

  const finish = () => {
    flush.current?.();
    const { last } = session.current;
    if (last !== null && isRecentField(field)) recordRecentValue(field, last as never);
    setOpen(false);
  };
  const begin = () => {
    session.current = { changes: 0, last: null };
    setRecent(isRecentField(field) ? readRecentValues(field) : []);
    setOpen(true);
  };

  const popover = useMotionPopover({
    open,
    ids: { trigger: triggerId },
    positioning: { placement: "bottom-start" },
    initialFocusEl: () =>
      // 選択肢は、選ばれている行の入力へ（先頭の行に移すと、その行が選ばれてしまう）
      contentRef.current?.querySelector<HTMLElement>(
        ".mll-choice__row.is-selected input, .mll-choice__row.is-selected select, .mll-choice__row.is-selected .mll-choice__radio",
      ) ??
      contentRef.current?.querySelector<HTMLElement>("input, select, .mll-ce__flag") ??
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
  };
}
