// 今の絞り込みの保存の操作（検索を保存・上書き）。チップ列と＋メニューが使う。

import { useCallback, useMemo, useRef } from "react";
import { useSetAtom } from "jotai";
import { useToast } from "../../../shared/ui/useToast";
import { smartFolderDialogAtom } from "./atoms";
import {
  isOverwritable,
  overwriteChange,
  overwriteUndoChange,
  saveOps,
  savedQueryOf,
  saveDialogTarget,
  type SaveOp,
} from "./saveSearch";
import type { ResolvedLibraryView } from "../../../entities/library/resolveLibraryView";
import { useSmartFolderEditor } from "./useSmartFolderEditor";
import { useLibraryActions } from "../../../entities/library/model/libraryNavigationHooks";

const NO_OPS: SaveOp[] = [];

export interface SaveSearchActions {
  /** 右端に出す操作（表示順）。ソートだけを変えたときは出ない */
  ops: SaveOp[];
  /** 「戻す」。条件とこのページのソートを保存どおりにする（履歴を積む） */
  reset: () => void;
  /** 「検索を保存」「別名で保存」。名前を入れるダイアログを開く */
  openSaveDialog: () => boolean;
  /** 「〇〇を上書き」。成功したらトーストの「元に戻す」で上書き前へ戻せる */
  overwrite: () => Promise<void>;
}

/** 「検索を保存」「別名で保存」。名前を入れるダイアログを開く。開けたかを返す（保存の下書きが通らないときはトーストだけ） */
export function useOpenSaveDialog(getView: () => ResolvedLibraryView | null): () => boolean {
  const setDialog = useSetAtom(smartFolderDialogAtom);
  const toast = useToast();
  return useCallback(() => {
    const view = getView();
    if (!view) return false;
    const saved = savedQueryOf(view);
    if (!saved.ok) {
      toast.show({ message: saved.message, variant: "error" });
      return false;
    }
    setDialog(saveDialogTarget(view));
    return true;
  }, [getView, setDialog, toast]);
}

export function useSaveSearch(view: ResolvedLibraryView | null): SaveSearchActions {
  const editor = useSmartFolderEditor();
  const { resetQuery } = useLibraryActions();
  const toast = useToast();
  const getView = useCallback(() => view, [view]);
  const openSaveDialog = useOpenSaveDialog(getView);
  const overwriting = useRef(false);

  const overwrite = useCallback(async () => {
    if (view?.kind !== "works" || !isOverwritable(view)) return;
    if (overwriting.current) return;
    const saved = savedQueryOf(view);
    if (!saved.ok) {
      toast.show({ message: saved.message, variant: "error" });
      return;
    }
    overwriting.current = true;
    const { folder } = view;
    const undoChange = overwriteUndoChange(view);
    let done: boolean;
    try {
      done = await editor.patch(folder.id, overwriteChange(view), {
        failureMessage: `「${folder.name}」を上書きできませんでした`,
        reenter: true,
      });
    } finally {
      overwriting.current = false;
    }
    if (!done) return;
    let undone = false;
    toast.show({
      message: `「${folder.name}」を上書きしました`,
      variant: "success",
      actionLabel: "元に戻す",
      onAction: () => {
        if (undone) return;
        undone = true;
        void editor.patch(folder.id, undoChange, { failureMessage: "元に戻せませんでした" });
      },
      dismissOnUnmount: false,
    });
  }, [view, editor, toast]);

  const ops = useMemo(() => (view ? saveOps(view) : NO_OPS), [view]);
  return { ops, reset: resetQuery, openSaveDialog, overwrite };
}
