import { useCallback, useEffect, useRef, useState } from "react";
import type { Work } from "@mimimilli/shared";
import {
  useClearPlayHistoryMutation,
  useRestorePlayHistoryMutation,
} from "../../../entities/work/model/workMutations";
import { apiErrorMessage } from "../../../shared/lib/apiError";
import { useLatest } from "../../../shared/lib/useLatest";
import { useToast } from "../../../shared/ui/useToast";

export interface WorkPlayHistoryClear {
  /** 消せる履歴があり、プレイヤーに読み込まれておらず、消している途中でもない */
  canClear: boolean;
  /** 消せる履歴があるが、プレイヤーに読み込まれているため消せない */
  blockedByPlayback: boolean;
  clear: () => Promise<void>;
}

const CLEARED_MESSAGE = "再生履歴を消しました";

/**
 * 作品の再生履歴を消し、トーストの「元に戻す」で消す前の値へ戻す。
 * プレイヤーに読み込まれている作品は、保存キューの再開位置が消去の後に届いて復活するため消せない。
 * 消している間や消したあとに作品が読み込まれたら、古い値で新しい履歴を上書きしないよう「元に戻す」を出さない。
 */
export function useWorkPlayHistoryClear(work: Work, isLoaded: boolean): WorkPlayHistoryClear {
  const toast = useToast();
  const clearMutation = useClearPlayHistoryMutation();
  const restoreMutation = useRestorePlayHistoryMutation();
  const hasHistory =
    work.resume !== null || work.lastPlayedAt !== null || work.lastCompletedAt !== null;
  const workId = work.id;
  const isLoadedRef = useLatest(isLoaded);
  const clearingRef = useRef(false);
  const [isClearing, setIsClearing] = useState(false);
  /** 消し始めてから一度でも読み込まれた */
  const loadedSinceClearRef = useRef(false);
  const undoOfferedRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!isLoaded) return;
    loadedSinceClearRef.current = true;
    if (undoOfferedRef.current) {
      undoOfferedRef.current = false;
      toast.dismiss();
    }
  }, [isLoaded, toast]);

  const clear = useCallback(async () => {
    if (clearingRef.current || isLoadedRef.current) return;
    clearingRef.current = true;
    loadedSinceClearRef.current = false;
    setIsClearing(true);
    let history;
    try {
      history = await clearMutation.mutateAsync(workId);
    } catch (cause) {
      // 消せなかったことは、画面を離れていても伝える
      toast.show({
        message: apiErrorMessage(cause, "再生履歴を消せませんでした"),
        variant: "error",
        dismissOnUnmount: false,
      });
      return;
    } finally {
      clearingRef.current = false;
      if (mountedRef.current) setIsClearing(false);
    }
    if (!mountedRef.current) return;
    if (loadedSinceClearRef.current || isLoadedRef.current) {
      toast.show({ message: CLEARED_MESSAGE, variant: "success" });
      return;
    }
    undoOfferedRef.current = true;
    toast.show({
      message: CLEARED_MESSAGE,
      variant: "success",
      actionLabel: "元に戻す",
      onAction: () => {
        undoOfferedRef.current = false;
        if (loadedSinceClearRef.current || isLoadedRef.current) return;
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
  }, [clearMutation, restoreMutation, toast, workId, isLoadedRef]);

  return {
    canClear: hasHistory && !isLoaded && !isClearing,
    blockedByPlayback: hasHistory && isLoaded,
    clear,
  };
}
