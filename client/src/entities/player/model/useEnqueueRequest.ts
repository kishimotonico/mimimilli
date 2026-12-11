import { useCallback } from "react";
import { isRootReconfiguringError } from "../../settings/apiErrorHelpers";
import { apiErrorMessage } from "../../../shared/lib/apiError";
import { useToast } from "../../../shared/ui/useToast";
import { usePlaybackService } from "./PlaybackServiceProvider";
import { NothingEnqueuedError, skippedMessage, type QueueRequest } from "./queueRequest";

/** キューへ入れる入口。service.enqueue を通し、失敗と入れられなかった項目をトーストで知らせる */
export function useEnqueueRequest() {
  const service = usePlaybackService();
  const toast = useToast();
  return useCallback(
    (request: QueueRequest) =>
      service.enqueue(request).then(
        ({ skipped }) => {
          if (skipped > 0) toast.error(skippedMessage(skipped));
        },
        (error: unknown) => {
          if (isRootReconfiguringError(error)) return;
          if (error instanceof NothingEnqueuedError) {
            toast.error(skippedMessage(error.skipped));
            return;
          }
          const fallback =
            request.place.kind === "replace"
              ? "作品の再生に失敗しました"
              : "キューへの追加に失敗しました";
          toast.error(apiErrorMessage(error, fallback));
        },
      ),
    [service, toast],
  );
}
