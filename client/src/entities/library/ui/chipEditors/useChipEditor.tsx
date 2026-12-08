import { useCallback, useRef, type ComponentType, type ReactNode } from "react";
import type { LibraryQuery } from "@mimimilli/shared";
import { useLibraryActions } from "../../model/libraryNavigationHooks";
import { QUERY_FIELD_EDITORS, type EditableField } from "./index";
import type { ApplyResult, EditorProps } from "./types";
import { useFieldPopover } from "./useFieldPopover";

interface ChipEditorState {
  open: boolean;
  /** チップの本文（Chip の trigger）に渡す */
  trigger: { id: string; controls: string | undefined; onClick: () => void };
  /** チップのそばに置くポップオーバー */
  popup: ReactNode;
  /** 下書きを効かせず・記録せずに閉じる。開いているチップの × で外すときに使う（外すのは1手だけにする） */
  abandon: () => void;
}

/**
 * チップを押すと開く、その欄の値だけを直すポップオーバー（ChipEditor）。値は route に効かせる。
 * 履歴は開いてから閉じるまでで1つ（最初に効かせたときに push、2回目から replace）。効かせても検索条件が変わらなければ数えない。
 * 履歴の戻る・進むで検索条件が替わったら、何も効かせず記録もせずに閉じる（戻った先の履歴を上書きしないため）。
 */
export function useChipEditor(field: EditableField, query: LibraryQuery): ChipEditorState {
  const actions = useLibraryActions();
  const changes = useRef(0);

  const commit = useCallback(
    (next: never): ApplyResult => {
      const result = actions.editField(field, next, changes.current === 0 ? "push" : "replace");
      if (!result.ok) return result;
      if (result.changed) changes.current += 1;
      return { ok: true };
    },
    [actions, field],
  );

  const Editor = QUERY_FIELD_EDITORS[field] as ComponentType<EditorProps<EditableField>>;
  const value = query[field];
  const popover = useFieldPopover({
    field,
    commit,
    onBegin: () => {
      changes.current = 0;
    },
    recordOnClose: true,
    closeOnHistoryApply: true,
    // 開いているチップ自身の ×（押すと下書きを効かせずに外す）を、ポップオーバーの内側として扱う。
    persistentElement: (triggerId) =>
      document.getElementById(triggerId)?.closest(".mll-chip")?.querySelector(".mll-chip__x") ??
      null,
    label: `${field}を直す`,
    render: ({ recent, apply, onFlush, close }) =>
      value === null ? null : (
        <Editor
          value={value as never}
          recent={recent as never}
          apply={apply as never}
          onFlush={onFlush}
          close={close}
        />
      ),
  });
  return {
    open: popover.open,
    trigger: { id: popover.triggerId, controls: popover.contentId, onClick: popover.toggle },
    popup: popover.popup,
    abandon: popover.abandon,
  };
}
