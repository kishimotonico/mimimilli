import { useCallback, useEffect, useRef } from "react";
import type { Work } from "@mimimilli/shared";
import {
  useClearPlayHistoryMutation,
  useRestorePlayHistoryMutation,
} from "../../../../entities/work/model/workMutations";
import { apiErrorMessage } from "../../../../shared/lib/apiError";
import { useToast } from "../../../../shared/ui/useToast";

export interface WorkPlayHistoryClear {
  /** 消せる履歴があり、プレイヤーに読み込まれていない */
  canClear: boolean;
  /** 消せる履歴があるが、プレイヤーに読み込まれているため消せない */
  blockedByPlayback: boolean;
  clear: () => Promise<void>;
}

/**
 * 作品の再生履歴を消し、トーストの「元に戻す」で消す前の値へ戻す。
 * プレイヤーに読み込まれている作品は、保存キューの再開位置が消去の後に届いて復活するため消せない。
 * 消したあとに作品が読み込まれたら、古い値で新しい履歴を上書きしないよう「元に戻す」を取り下げる。
 */
export function useWorkPlayHistoryClear(work: Work, isLoaded: boolean): WorkPlayHistoryClear {
  const toast = useToast();
  const clearMutation = useClearPlayHistoryMutation();
  const restoreMutation = useRestorePlayHistoryMutation();
  const hasHistory = work.resume !== null || work.lastPlayedAt !== null;
  const workId = work.id;
  const undoOfferedRef = useRef(false);

  useEffect(() => {
    if (isLoaded && undoOfferedRef.current) {
      undoOfferedRef.current = false;
      toast.dismiss();
    }
  }, [isLoaded, toast]);

  const clear = useCallback(async () => {
    let history;
    try {
      history = await clearMutation.mutateAsync(workId);
    } catch (cause) {
      toast.error(apiErrorMessage(cause, "再生履歴を消せませんでした"));
      return;
    }
    undoOfferedRef.current = true;
    toast.show({
      message: "再生履歴を消しました",
      variant: "success",
      actionLabel: "元に戻す",
      onAction: () => {
        undoOfferedRef.current = false;
        void (async () => {
          try {
            await restoreMutation.mutateAsync({ workId, history });
          } catch (cause) {
            toast.show({
              message: apiErrorMessage(cause, "再生履歴を元に戻せませんでした"),
              variant: "error",
              dismissOnUnmount: false,
            });
          }
        })();
      },
      onDismiss: () => {
        undoOfferedRef.current = false;
      },
    });
  }, [clearMutation, restoreMutation, toast, workId]);

  return { canClear: hasHistory && !isLoaded, blockedByPlayback: hasHistory && isLoaded, clear };
}
