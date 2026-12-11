import { useState, type ReactNode } from "react";
import { AnimatePresence } from "motion/react";
import type { Work } from "@mimimilli/shared";
import { useFetchInPlaylists } from "../../../entities/playlist/model/useFetchInPlaylists";
import { apiErrorMessage } from "../../../shared/lib/apiError";
import ConfirmDialog from "../../../shared/ui/dialog/ConfirmDialog";
import { useToast } from "../../../shared/ui/useToast";
import type { UnregisterWorkMutation } from "../../../entities/work/model/workMutations";

interface UseWorkUnregisterConfirmOptions {
  work: Work;
  deleteMutation: UnregisterWorkMutation;
  /**
   * 解除の確定時に呼び、解除が成功したあとの振る舞いを返す（一覧の選択を外す、フォーカスを移す、など）。
   * 確定時に決めておくこと（移し先など）は呼び出し側が持つ
   */
  prepareUnregister: (workId: string) => () => void;
}

/** 登録解除の確認ダイアログと、確定後の解除・通知。`dialog` を描画に含め、`request` で開く。 */
export function useWorkUnregisterConfirm({
  work,
  deleteMutation,
  prepareUnregister,
}: UseWorkUnregisterConfirmOptions): { request: () => void; dialog: ReactNode } {
  const [isOpen, setIsOpen] = useState(false);
  const [inPlaylists, setInPlaylists] = useState(false);
  const toast = useToast();
  const fetchInPlaylists = useFetchInPlaylists();

  const unregister = async (afterUnregister: () => void) => {
    const title = work.title;
    try {
      await deleteMutation.mutateAsync(work.id);
    } catch (cause) {
      toast.error(apiErrorMessage(cause, "登録解除に失敗しました"));
      return;
    }
    afterUnregister();
    toast.show({
      message: `「${title}」を登録解除しました`,
      variant: "success",
      // 解除成功でこの作品の詳細が404になり呼び出し元がアンマウントされるため、
      // 通知は発行元の生存に縛らない
      dismissOnUnmount: false,
    });
  };

  return {
    request: () => {
      void fetchInPlaylists({ workIds: [work.id] }).then((found) => {
        setInPlaylists(found);
        setIsOpen(true);
      });
    },
    dialog: (
      <AnimatePresence>
        {isOpen && (
          <ConfirmDialog
            title="登録解除"
            message={`「${work.title}」をライブラリから外します。タグや再生履歴（mimimilli.json）は消え、${inPlaylists ? "プレイリストからも外れます。" : ""}音声などのファイルは残ります。`}
            confirmLabel="解除する"
            onConfirm={() => {
              const afterUnregister = prepareUnregister(work.id);
              setIsOpen(false);
              void unregister(afterUnregister);
            }}
            onCancel={() => setIsOpen(false)}
          />
        )}
      </AnimatePresence>
    ),
  };
}
