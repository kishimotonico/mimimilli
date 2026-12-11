import { useRef, useState, type ReactNode } from "react";
import { AnimatePresence } from "motion/react";
import { useAtomValue, useSetAtom } from "jotai";
import { dropFilesSelectionOfAtom } from "../model/filesNavigationActions";
import {
  clearPendingProjectionAtom,
  pendingProjectionsAtom,
  setPendingProjectionAtom,
} from "../model/filesWorkActionState";
import { useIsMutating, useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "../../../shared/ui/useToast";
import { I } from "../../../shared/ui/Icon";
import Button from "../../../shared/ui/Button";
import ConfirmDialog from "../../../shared/ui/dialog/ConfirmDialog";
import { useFetchInPlaylists } from "../../../entities/playlist/model/useFetchInPlaylists";
import { coverSkipMessage } from "../../../entities/dlsite/coverSkip";
import { updateCachesAfterRegistration } from "../../../entities/work/model/workCacheUpdates";
import {
  useReassignWorkIdentityMutation,
  useUnregisterWorkMutation,
  WORK_MUTATION_KEYS,
} from "../../../entities/work/model/workMutations";
import { getWorkRegisterPreview } from "../api";
import { apiErrorMessage } from "../../../shared/lib/apiError";
import { useIdentityConflictFor } from "../model/useIdentityConflict";
import RegisterWorkDialog from "./RegisterWorkDialog";
import { SourceProjectionNotice } from "../../../entities/work/ui/SourceProjectionNotice";
import {
  projectionNoticeMessage,
  sourceMutationErrorMessage,
} from "../../../entities/work/sourceMutation";
import type {
  IdentityConflict,
  WorkRegisterPreview,
  WorkSourceMutationResult,
  WorkspacePath,
} from "@mimimilli/shared";
import { classifyFile, isWorkFolder, isSingleFileWork, type FsEntry } from "../model/types";

interface FilePreviewWorkActionsProps {
  entry: FsEntry;
  /** 再生ボタン等、登録ワークフロー以外のアクション。存在すれば登録ボタンと同じ行に並ぶ */
  playActions: ReactNode;
  onWorkRegistered?: () => void | Promise<unknown>;
}

interface IdentityConflictSectionProps {
  identityConflict: IdentityConflict;
  currentPath: string;
  isDir: boolean;
  reassignDisabled: boolean;
  onReassign: () => void;
}

/** ID重複セクション。identityConflictがある（＝entryが重複対象のフォルダーまたはメタファイル）
 *  ときだけ描画されるので、他のpathsとの絞り込みをnon-nullな引数として受け取れる */
function IdentityConflictSection({
  identityConflict,
  currentPath,
  isDir,
  reassignDisabled,
  onReassign,
}: IdentityConflictSectionProps) {
  const conflictingPaths = identityConflict.paths.filter((path) => path !== currentPath);
  return (
    <section className="mle-identity-conflict" aria-label="ID重複">
      <span className="mle-identity-conflict-badge">ID重複</span>
      <p>同じWork IDを持つ{isDir ? "フォルダー" : "メタファイル"}があります。</p>
      <div className="mle-identity-conflict__paths">
        {conflictingPaths.map((path) => (
          <code key={path}>{path}</code>
        ))}
      </div>
      <Button variant="primary" disabled={reassignDisabled} onClick={onReassign}>
        別の作品として取り込む
      </Button>
    </section>
  );
}

/** 作品登録ワークフロー（登録・解除・ID重複の取り込み）を一括で扱う。mutation・確認/登録
 *  ダイアログ・アクション行・ID重複セクションの描画までをここに閉じる（メディア
 *  描画（FilePreviewMedia.tsx）とはここで境界を分ける）。 */
export default function FilePreviewWorkActions({
  entry,
  playActions,
  onWorkRegistered,
}: FilePreviewWorkActionsProps) {
  const identityConflict = useIdentityConflictFor(entry.path);
  const isDir = classifyFile(entry) === "dir";
  const kind = classifyFile(entry);
  const isWorkFolderEntry = isWorkFolder(entry);
  const isSingleFileWorkEntry = isSingleFileWork(entry);
  const queryClient = useQueryClient();
  const toast = useToast();
  const dropSelection = useSetAtom(dropFilesSelectionOfAtom);
  const dialogSerial = useRef(0);
  const [registerTarget, setRegisterTarget] = useState<{
    id: number;
    preview: WorkRegisterPreview;
  } | null>(null);
  const [showUnregisterConfirm, setShowUnregisterConfirm] = useState(false);
  const [inPlaylists, setInPlaylists] = useState(false);
  const fetchInPlaylists = useFetchInPlaylists();
  const [showReassignConfirm, setShowReassignConfirm] = useState(false);
  const pendingProjection = useAtomValue(pendingProjectionsAtom).get(entry.path) ?? null;
  const setPendingProjection = useSetAtom(setPendingProjectionAtom);
  const clearPendingProjection = useSetAtom(clearPendingProjectionAtom);
  const creating = useIsMutating({
    mutationKey: WORK_MUTATION_KEYS.register,
    predicate: (mutation) => (mutation.state.variables as { path?: string }).path === entry.path,
  });
  const unregistering = useIsMutating({
    mutationKey: WORK_MUTATION_KEYS.unregister,
    predicate: (mutation) => entry.workId != null && mutation.state.variables === entry.workId,
  });
  const reassigning = useIsMutating({
    mutationKey: WORK_MUTATION_KEYS.reassign,
    predicate: (mutation) => mutation.state.variables === entry.path,
  });
  const unregisterBusy = unregistering > 0;
  const reassignBusy = reassigning > 0;

  const unregisterMutation = useUnregisterWorkMutation();
  const unregister = async (workId: string) => {
    try {
      await unregisterMutation.mutateAsync(workId);
    } catch (cause) {
      toast.error(apiErrorMessage(cause, "登録解除に失敗しました"));
      return;
    }
    setShowUnregisterConfirm(false);
    clearPendingProjection(entry.path);
    await onWorkRegistered?.();
  };

  const reassignMutation = useReassignWorkIdentityMutation();
  // 後続の画面操作は mutateAsync の完了を待って行う。呼び出し側の onSuccess は、
  // 一覧の再取得でこの部品がアンマウントされると実行されない。
  const reassign = async (path: WorkspacePath) => {
    let result: WorkSourceMutationResult;
    try {
      result = await reassignMutation.mutateAsync(path);
    } catch (cause) {
      toast.error(sourceMutationErrorMessage(cause, "別の作品としての取り込みに失敗しました"));
      return;
    }
    setShowReassignConfirm(false);
    if (entry.isDir) {
      setPendingProjection({ path: entry.path, result });
    } else {
      // 再採番したメタファイルは一覧から消えるため、親フォルダーへ移って結果を通知で伝える
      dropSelection(entry.path);
      const message = projectionNoticeMessage(result.projection);
      if (message) {
        toast.show({
          message,
          variant: "warning",
          dismissOnUnmount: false,
        });
      }
    }
    await onWorkRegistered?.();
  };

  const registerPreviewMutation = useMutation({
    mutationFn: (path: WorkspacePath) => getWorkRegisterPreview(path),
    onSuccess: async (preview) => {
      if (preview.alreadyRegistered) {
        toast.error("この場所は既に作品として登録されています");
        await updateCachesAfterRegistration(queryClient);
        await onWorkRegistered?.();
        return;
      }
      dialogSerial.current += 1;
      setRegisterTarget({ id: dialogSerial.current, preview });
    },
    onError: (cause) => {
      toast.error(apiErrorMessage(cause, "登録情報の取得に失敗しました"));
    },
  });

  const canRegisterFolder = isDir && !entry.workId;
  const canRegisterFile = kind === "audio" && !entry.workId;

  const workActions =
    canRegisterFolder || canRegisterFile ? (
      <Button
        variant="primary"
        icon={I.add}
        disabled={registerPreviewMutation.isPending || creating > 0}
        onClick={() => {
          toast.dismiss();
          registerPreviewMutation.mutate(entry.path);
        }}
      >
        {isDir ? "このフォルダーを作品として登録" : "このファイルを作品として登録"}
      </Button>
    ) : (isWorkFolderEntry || isSingleFileWorkEntry) && entry.workId ? (
      <Button
        variant="ghost"
        disabled={unregisterBusy}
        onClick={() => {
          toast.dismiss();
          if (!entry.workId) return;
          void fetchInPlaylists({ workIds: [entry.workId] }).then((found) => {
            setInPlaylists(found);
            setShowUnregisterConfirm(true);
          });
        }}
      >
        登録解除
      </Button>
    ) : null;

  return (
    <>
      {(playActions != null || workActions != null) && (
        <div className="mle-fprev__actions">
          {playActions}
          {workActions}
        </div>
      )}
      {pendingProjection && (
        <SourceProjectionNotice
          projection={pendingProjection.projection}
          path={entry.path}
          onProjected={(result) => setPendingProjection({ path: entry.path, result })}
        />
      )}
      {identityConflict && (
        <IdentityConflictSection
          identityConflict={identityConflict}
          currentPath={entry.path}
          isDir={entry.isDir}
          reassignDisabled={reassignBusy}
          onReassign={() => setShowReassignConfirm(true)}
        />
      )}

      <AnimatePresence>
        {registerTarget && (
          <RegisterWorkDialog
            key={registerTarget.id}
            folderPath={entry.path}
            targetKind={isDir ? "folder" : "file"}
            preview={registerTarget.preview}
            onRegistered={(result) => {
              setPendingProjection({ path: entry.path, result });
              if (result.coverSkipped !== null) {
                toast.show({
                  message: `作品を登録しました。${coverSkipMessage(result.coverSkipped)}`,
                  variant: "warning",
                  dismissOnUnmount: false,
                });
              }
              void onWorkRegistered?.();
            }}
            onClose={() => setRegisterTarget(null)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showUnregisterConfirm && (
          <ConfirmDialog
            title="登録解除"
            message={`${
              isSingleFileWorkEntry
                ? "このファイルの作品データ（再生履歴・タグを含む）と管理ファイル（.mimimilli.json）を削除します。"
                : "このフォルダーの作品データ（再生履歴・タグを含む）と管理ファイル（mimimilli.json）を削除します。"
            }${inPlaylists ? "プレイリストからも外れます。" : ""}${
              isSingleFileWorkEntry
                ? "音声ファイル自体は削除されません。"
                : "音声などの物理ファイルは削除されません。"
            }`}
            confirmLabel="解除する"
            onConfirm={() => {
              if (entry.workId) void unregister(entry.workId);
            }}
            onCancel={() => setShowUnregisterConfirm(false)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showReassignConfirm && (
          <ConfirmDialog
            title="別の作品として取り込む"
            message={`「${entry.path}」のWork IDを新しくして、別の作品として取り込みます。再生履歴やタグなどのユーザー状態は引き継ぎません。`}
            confirmLabel="取り込む"
            onConfirm={() => void reassign(entry.path)}
            onCancel={() => setShowReassignConfirm(false)}
          />
        )}
      </AnimatePresence>
    </>
  );
}
