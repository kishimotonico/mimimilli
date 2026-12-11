import { useEffect, useRef, useState } from "react";
import { AnimatePresence } from "motion/react";
import type { WorkListItem } from "@mimimilli/shared";
import { useFetchInPlaylists } from "../../../entities/playlist/model/useFetchInPlaylists";
import ConfirmDialog from "../../../shared/ui/dialog/ConfirmDialog";
import { useLatest } from "../../../shared/lib/useLatest";
import { viewSelectionScopeKey } from "../../../entities/library/model/folderWorksRequest";
import type { ResolvedLibraryView } from "../../../entities/library/resolveLibraryView";
import { useWorkSelection } from "../../../entities/library/model/useWorkSelection";
import { useWorkBulkActions } from "../../../widgets/work-list/ui/WorkBulkActionsProvider";
import { useUnregisterAftermath } from "./useUnregisterAftermath";

interface WorkBulkUnregisterFlowProps {
  ids: readonly string[];
  view: ResolvedLibraryView;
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
  view,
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
  const bulk = useWorkBulkActions();
  const { moveCursorTo } = useWorkSelection();
  const afterUnregister = useUnregisterAftermath(view);
  const latest = useLatest({ view });
  const fetchInPlaylists = useFetchInPlaylists();
  // 引き終わってから確認を出す（文面を確定してから見せる）
  const [inPlaylists, setInPlaylists] = useState<boolean | null>(null);
  useEffect(() => {
    let cancelled = false;
    void fetchInPlaylists({ workIds: [...ids] }).then((found) => {
      if (!cancelled) setInPlaylists(found);
    });
    return () => {
      cancelled = true;
    };
    // 確認は開いたときの ids で引く
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const title =
    ids.length === 1
      ? `「${works.find((work) => work.id === ids[0])?.title ?? "この作品"}」を登録解除しますか？`
      : `${ids.length}件の作品を登録解除しますか？`;

  const confirm = async () => {
    running.current = true;
    setOpen(false);
    const startedKey = viewSelectionScopeKey(view);
    const commit = afterUnregister(ids);
    const { failedIds } = await bulk.unregister(ids);
    running.current = false;
    if (mounted.current && viewSelectionScopeKey(latest.current.view) === startedKey) {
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
      {open && inPlaylists !== null && (
        <ConfirmDialog
          key="unregister"
          title={title}
          message={`再生履歴・お気に入り・タグなどのユーザーデータも消え${inPlaylists ? "、プレイリストからも外れ" : ""}ます。ファイルは削除されず、再スキャンすると登録し直せますが、ユーザーデータは戻りません。`}
          confirmLabel="登録解除"
          onConfirm={() => void confirm()}
          onCancel={() => setOpen(false)}
        />
      )}
    </AnimatePresence>
  );
}
