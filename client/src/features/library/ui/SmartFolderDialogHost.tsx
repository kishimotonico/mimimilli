import { useAtom } from "jotai";
import { AnimatePresence } from "motion/react";
import {
  ALL_SMART_FOLDER_ID,
  INITIAL_SORT,
  type SmartFolderWrite,
  type SortId,
} from "@mimimilli/shared";
import { useTagPrefixes } from "../../../entities/tag/useTagPrefixes";
import { smartFolderDialogAtom } from "../model/atoms";
import type { LibraryViewState } from "../../../entities/library/model/libraryViewState";
import { useLibraryViewSelect } from "../../../entities/library/model/libraryNavigationHooks";
import { shallowEqual } from "../../../shared/lib/shallowEqual";
import { changedColumns, type SmartFolderDialogTarget } from "../model/smartFolderEditing";
import { useSmartFolderEditor } from "../model/useSmartFolderEditor";
import SmartFolderDialog from "./SmartFolderDialog";

function selectAllSort(state: LibraryViewState): {
  foldersReady: boolean;
  allSort: SortId | undefined;
} {
  if (state.foldersStatus !== "ready") return { foldersReady: false, allSort: undefined };
  return {
    foldersReady: true,
    allSort:
      state.folders.find((folder) => folder.id === ALL_SMART_FOLDER_ID)?.sort?.id ?? INITIAL_SORT,
  };
}

/** スマートフォルダーのダイアログの唯一の描画場所。サイドバーを閉じていても出せるよう、サイドバーの外に置く */
export default function SmartFolderDialogHost() {
  const [dialog, setDialog] = useAtom(smartFolderDialogAtom);
  const { foldersReady, allSort } = useLibraryViewSelect(selectAllSort, shallowEqual);
  if (dialog && foldersReady && !allSort) {
    throw new Error("「すべて」の既定のソートがありません");
  }
  return (
    <AnimatePresence>
      {dialog && allSort && (
        <HostedDialog
          key={
            dialog.kind === "group" || dialog.kind === "save"
              ? dialog.kind
              : `${dialog.kind}:${dialog.folder.id}`
          }
          dialog={dialog}
          allSort={allSort}
          onClose={() => setDialog(null)}
        />
      )}
    </AnimatePresence>
  );
}

function HostedDialog({
  dialog,
  allSort,
  onClose,
}: {
  dialog: SmartFolderDialogTarget;
  allSort: SortId;
  onClose: () => void;
}) {
  const editor = useSmartFolderEditor();
  const { tagPrefixes } = useTagPrefixes();
  const save = async (data: SmartFolderWrite) => {
    if (dialog.kind === "edit") {
      const change = changedColumns(dialog.folder, data);
      const saved =
        Object.keys(change).length === 0 || (await editor.patch(dialog.folder.id, change));
      if (saved) onClose();
      return saved;
    }
    const created = await editor.create(data);
    if (!created) return false;
    onClose();
    return true;
  };

  return (
    <SmartFolderDialog
      target={dialog}
      allSort={allSort}
      tagPrefixes={tagPrefixes}
      onSave={save}
      onClose={onClose}
    />
  );
}
