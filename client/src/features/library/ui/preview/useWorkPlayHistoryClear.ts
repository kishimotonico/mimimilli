import { useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { Work } from "@mimimilli/shared";
import {
  useClearPlayHistoryMutation,
  useRestorePlayHistoryMutation,
} from "../../../../entities/work/model/workMutations";
import { WORK_QUERY_KEYS } from "../../../../entities/work/queryKeys";
import { apiErrorMessage } from "../../../../shared/lib/apiError";
import { useToast } from "../../../../shared/ui/useToast";

export interface WorkPlayHistoryClear {
  /** 消せる履歴があり、プレイヤーに読み込まれていない */
  canClear: boolean;
  clear: () => void;
}

/**
 * 作品の再生履歴を消し、トーストの「元に戻す」で消す前の値へ戻す。
 * プレイヤーに読み込まれている作品は、保存キューの再開位置が消去の後に届いて復活するため消せない。
 */
export function useWorkPlayHistoryClear(work: Work, isLoaded: boolean): WorkPlayHistoryClear {
  const queryClient = useQueryClient();
  const toast = useToast();
  const clearMutation = useClearPlayHistoryMutation();
  const restoreMutation = useRestorePlayHistoryMutation();
  const hasHistory = work.resume !== null || work.lastPlayedAt !== null;
  const workId = work.id;

  const clear = useCallback(() => {
    clearMutation.mutate(workId, {
      onSuccess: (history) => {
        toast.show({
          message: "再生履歴を消しました",
          variant: "success",
          actionLabel: "元に戻す",
          onAction: () =>
            restoreMutation.mutate(
              { workId, history },
              {
                onError: (error) => {
                  toast.show({
                    message: apiErrorMessage(error, "再生履歴を元に戻せませんでした"),
                    variant: "error",
                    dismissOnUnmount: false,
                  });
                  void queryClient.invalidateQueries({ queryKey: WORK_QUERY_KEYS.detail(workId) });
                },
              },
            ),
        });
      },
      onError: (error) => toast.error(apiErrorMessage(error, "再生履歴を消せませんでした")),
    });
  }, [clearMutation, restoreMutation, queryClient, toast, workId]);

  return { canClear: hasHistory && !isLoaded, clear };
}
