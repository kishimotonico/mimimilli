import { useCallback, useEffect, useRef } from "react";
import type { WorkBulkChangeResult } from "@mimimilli/shared";
import {
  useBulkAddWorkTagMutation,
  useBulkBookmarkWorksMutation,
  useBulkRemoveWorkTagMutation,
} from "../../../entities/work/model/workMutations";
import { useToast } from "../../../shared/ui/useToast";
import { workBulkAssignErrorMessage, workBulkAssignMessages } from "./workBulkAssign";
import type { WorkDropAction } from "./workDrag";

/** 作品をまとめてお気に入りにする／タグを付け、結果をトーストの「元に戻す」付きで伝える。
 *  処理中に発行元が消えたら、成功の「元に戻す」は出さず失敗だけを伝える */
export function useWorkBulkAssign(): (action: WorkDropAction, ids: readonly string[]) => void {
  const toast = useToast();
  const { mutateAsync: bookmark } = useBulkBookmarkWorksMutation();
  const { mutateAsync: addTag } = useBulkAddWorkTagMutation();
  const { mutateAsync: removeTag } = useBulkRemoveWorkTagMutation();
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  return useCallback(
    (action, ids) => {
      const run = (workIds: readonly string[], on: boolean): Promise<WorkBulkChangeResult> => {
        if (action.kind === "bookmark") return bookmark({ workIds, bookmarked: on });
        return on ? addTag({ workIds, tag: action.tag }) : removeTag({ workIds, tag: action.tag });
      };

      const undo = (changedIds: readonly string[]) => {
        run(changedIds, false).then(
          (result) => {
            if (result.failedIds.length > 0) {
              toast.error(`${result.failedIds.length}件は元に戻せませんでした`);
            }
          },
          () => toast.error("元に戻せませんでした"),
        );
      };

      run(ids, true).then(
        (result) => {
          const messages = workBulkAssignMessages(action, {
            changed: result.changedIds.length,
            failed: result.failedIds.length,
            total: ids.length,
          });
          if (messages.failed) toast.error(messages.failed);
          if (!mounted.current) return;
          if (messages.done) {
            const changedIds = result.changedIds;
            toast.show({
              message: messages.done,
              variant: "success",
              actionLabel: "元に戻す",
              onAction: () => undo(changedIds),
            });
          } else if (messages.already) {
            toast.show({ message: messages.already, variant: "info" });
          }
        },
        () => toast.error(workBulkAssignErrorMessage(action)),
      );
    },
    [toast, bookmark, addTag, removeTag],
  );
}
