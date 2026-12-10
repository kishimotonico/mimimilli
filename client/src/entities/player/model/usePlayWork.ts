import { useCallback, useMemo } from "react";
import { isRootReconfiguringError } from "../../settings/apiErrorHelpers";
import { apiErrorMessage } from "../../../shared/lib/apiError";
import { useToast } from "../../../shared/ui/useToast";
import { usePlaybackService } from "./PlaybackServiceProvider";
import type { EnqueueTrack, PlayableWork } from "./playbackService";

/** 作品を鳴らし始める入口。準備に失敗したらトーストで知らせる */
export function usePlayWork() {
  const service = usePlaybackService();
  const toast = useToast();

  const reportWith = useCallback(
    (fallback: string) => (started: Promise<void>) =>
      started.catch((error: unknown) => {
        if (!isRootReconfiguringError(error)) toast.error(apiErrorMessage(error, fallback));
      }),
    [toast],
  );
  const report = useMemo(() => reportWith("作品の再生に失敗しました"), [reportWith]);
  const reportEnqueue = useMemo(() => reportWith("キューへの追加に失敗しました"), [reportWith]);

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

  const enqueueWorks = useCallback(
    (works: readonly PlayableWork[], at: "next" | "end") =>
      reportEnqueue(service.enqueueWorks(works, at)),
    [reportEnqueue, service],
  );
  const enqueueTrack = useCallback(
    (track: EnqueueTrack, at: "next" | "end") => reportEnqueue(service.enqueueTrack(track, at)),
    [reportEnqueue, service],
  );

  return useMemo(
    () => ({ playWork, resumeWork, playTrack, enqueueWorks, enqueueTrack }),
    [playWork, resumeWork, playTrack, enqueueWorks, enqueueTrack],
  );
}
