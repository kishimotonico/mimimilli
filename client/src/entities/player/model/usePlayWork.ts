import { useCallback, useMemo } from "react";
import { isRootReconfiguringError } from "../../settings/apiErrorHelpers";
import { apiErrorMessage } from "../../../shared/lib/apiError";
import { useToast } from "../../../shared/ui/useToast";
import { usePlaybackService } from "./PlaybackServiceProvider";
import type { PlayableWork } from "./playbackService";

/** 作品を鳴らし始める入口。準備に失敗したらトーストで知らせる */
export function usePlayWork() {
  const service = usePlaybackService();
  const toast = useToast();

  const report = useCallback(
    (started: Promise<void>) =>
      started.catch((error: unknown) => {
        if (!isRootReconfiguringError(error)) {
          toast.error(apiErrorMessage(error, "作品の再生に失敗しました"));
        }
      }),
    [toast],
  );

  const playWork = useCallback(
    (work: PlayableWork) => report(service.playWork(work, { kind: "head" })),
    [report, service],
  );
  const resumeWork = useCallback(
    (work: PlayableWork) => report(service.playWork(work, { kind: "resume" })),
    [report, service],
  );
  const playTrack = useCallback(
    (work: PlayableWork, trackId: string) => report(service.playTrackRow(work, trackId)),
    [report, service],
  );

  return useMemo(() => ({ playWork, resumeWork, playTrack }), [playWork, resumeWork, playTrack]);
}
