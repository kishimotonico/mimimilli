import { useAtom } from "jotai";
import { AnimatePresence } from "motion/react";
import type { SmartFolderWrite } from "@mimimilli/shared";
import { useTagPrefixes } from "../../../entities/tag/useTagPrefixes";
import { smartFolderDialogAtom } from "../model/atoms";
import { changedColumns, type SmartFolderDialogTarget } from "../model/smartFolderEditing";
import { useSmartFolderEditor } from "../model/useSmartFolderEditor";
import SmartFolderDialog from "./SmartFolderDialog";

/** スマートフォルダーのダイアログの唯一の描画場所。サイドバーを閉じていても出せるよう、サイドバーの外に置く */
export default function SmartFolderDialogHost() {
  const [dialog, setDialog] = useAtom(smartFolderDialogAtom);
  return (
    <AnimatePresence>
      {dialog && (
        <HostedDialog
          key={
            dialog.kind === "group" || dialog.kind === "save"
              ? dialog.kind
              : `${dialog.kind}:${dialog.folder.id}`
          }
          dialog={dialog}
          onClose={() => setDialog(null)}
        />
      )}
    </AnimatePresence>
  );
}

function HostedDialog({
  dialog,
  onClose,
}: {
  dialog: SmartFolderDialogTarget;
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
    <SmartFolderDialog target={dialog} tagPrefixes={tagPrefixes} onSave={save} onClose={onClose} />
  );
}
