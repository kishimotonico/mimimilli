import { useCallback, useMemo } from "react";
import type { Work } from "@mimimilli/shared";
import { isRootReconfiguringError } from "../../settings/apiErrorHelpers";
import { apiErrorMessage } from "../../../shared/lib/apiError";
import { useToast } from "../../../shared/ui/useToast";
import type { InsertAt } from "./playbackIO";
import { usePlaybackService } from "./PlaybackServiceProvider";
import type { WorkStart } from "./queue";
import {
  NothingEnqueuedError,
  playFilesRequest,
  skippedMessage,
  type PlaybackFile,
  startWorkAt,
  type QueueRequest,
} from "./queueRequest";

export interface PlayableWork {
  id: string;
  status: Work["status"];
}

/** 画面からキューへ入れる入口。どれも service.enqueue を通し、失敗したらトーストで知らせる */
export function usePlayWork() {
  const service = usePlaybackService();
  const toast = useToast();

  const enqueue = useCallback(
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

  const playWorkFrom = useCallback(
    async (work: PlayableWork, from: WorkStart) => {
      if (work.status !== "ok") return;
      await enqueue({
        items: [{ kind: "work", workId: work.id }],
        place: { kind: "replace", start: startWorkAt(0, from) },
      });
    },
    [enqueue],
  );
  const playWork = useCallback(
    (work: PlayableWork) => playWorkFrom(work, { kind: "head" }),
    [playWorkFrom],
  );
  const resumeWork = useCallback(
    (work: PlayableWork) => playWorkFrom(work, { kind: "resume" }),
    [playWorkFrom],
  );
  /** 作品ページのトラック行。今のまとまりにあればそこへ移り、無ければ作品まるごとで置き換える */
  const playTrack = useCallback(
    (work: PlayableWork, trackId: string) => playWorkFrom(work, { kind: "track", trackId }),
    [playWorkFrom],
  );
  const enqueueWorks = useCallback(
    async (works: readonly Pick<PlayableWork, "id">[], at: InsertAt) => {
      if (works.length === 0) return;
      await enqueue({
        items: works.map((work) => ({ kind: "work", workId: work.id })),
        place: { kind: "insert", at },
      });
    },
    [enqueue],
  );
  const enqueueTrack = useCallback(
    (workId: string, trackId: string, at: InsertAt) =>
      enqueue({ items: [{ kind: "track", workId, trackId }], place: { kind: "insert", at } }),
    [enqueue],
  );

  /** Files のファイル列でキューを置き換え、startIndex のファイルから鳴らす */
  const playFiles = useCallback(
    (files: readonly PlaybackFile[], startIndex: number) =>
      enqueue(playFilesRequest(files, startIndex)),
    [enqueue],
  );

  return useMemo(
    () => ({
      playWork,
      resumeWork,
      playTrack,
      enqueueWorks,
      enqueueTrack,
      playFiles,
    }),
    [playWork, resumeWork, playTrack, enqueueWorks, enqueueTrack, playFiles],
  );
}
