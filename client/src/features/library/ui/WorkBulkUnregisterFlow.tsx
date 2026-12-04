import { useEffect, useRef, useState } from "react";
import { AnimatePresence } from "motion/react";
import type { WorkListItem } from "@mimimilli/shared";
import ConfirmDialog from "../../../shared/ui/dialog/ConfirmDialog";
import { useLatest } from "../../../shared/lib/useLatest";
import { workSelectionScopeKey } from "../model/folderWorksRequest";
import type { ReadyLibraryNavigation } from "../model/useLibraryNavigation";
import { useWorkSelection } from "../model/useWorkSelection";
import { useLibraryBulkActions } from "./LibraryBulkActionsProvider";
import { useUnregisterAftermath } from "./useUnregisterAftermath";

interface WorkBulkUnregisterFlowProps {
  ids: readonly string[];
  nav: ReadyLibraryNavigation;
  works: readonly WorkListItem[];
  /** 確認を取り下げたとき、または解除の処理が終わったとき */
  onDone: () => void;
}

/**
 * 登録解除の確認から、解除、後始末まで。解除できなかった作品は、選択との積（useReconcileWorkSelection）で
 * 選択に残り、カーソルとフォーカスはその先頭へ寄せる。処理中に一覧に入る作品の集合が変わった・一覧を離れたときは、
 * 後始末をしない
 */
export default function WorkBulkUnregisterFlow({
  ids,
  nav,
  works,
  onDone,
}: WorkBulkUnregisterFlowProps) {
  const [open, setOpen] = useState(true);
  const running = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const bulk = useLibraryBulkActions();
  const { moveCursorTo } = useWorkSelection();
  const afterUnregister = useUnregisterAftermath(nav.view, nav.view.q);
  const latest = useLatest({ nav });

  const title =
    ids.length === 1
      ? `「${works.find((work) => work.id === ids[0])?.title ?? "この作品"}」を登録解除しますか？`
      : `${ids.length}件の作品を登録解除しますか？`;

  const confirm = async () => {
    running.current = true;
    setOpen(false);
    const startedKey = workSelectionScopeKey(nav.view);
    const commit = afterUnregister(ids);
    const { failedIds } = await bulk.unregister(ids);
    running.current = false;
    if (mounted.current && workSelectionScopeKey(latest.current.nav.view) === startedKey) {
      const failed = ids.filter((id) => failedIds.includes(id));
      if (failed[0] !== undefined) moveCursorTo(failed[0]);
      commit(
        ids.filter((id) => !failedIds.includes(id)),
        failed,
      );
    }
    onDone();
  };

  return (
    <AnimatePresence onExitComplete={() => !running.current && onDone()}>
      {open && (
        <ConfirmDialog
          key="unregister"
          title={title}
          message="再生履歴・お気に入り・タグなどのユーザーデータも消えます。ファイルは削除されず、再スキャンすると登録し直せますが、ユーザーデータは戻りません。"
          confirmLabel="登録解除"
          onConfirm={() => void confirm()}
          onCancel={() => setOpen(false)}
        />
      )}
    </AnimatePresence>
  );
}
