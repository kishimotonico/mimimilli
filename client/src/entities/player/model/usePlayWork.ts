import { useCallback, useMemo } from "react";
import type { Work } from "@mimimilli/shared";
import { isRootReconfiguringError } from "../../settings/apiErrorHelpers";
import { apiErrorMessage } from "../../../shared/lib/apiError";
import { useToast } from "../../../shared/ui/useToast";
import type { InsertAt } from "./playbackIO";
import { usePlaybackService } from "./PlaybackServiceProvider";
import type { QueueRequest } from "./queueRequest";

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
      service.enqueue(request).catch((error: unknown) => {
        if (isRootReconfiguringError(error)) return;
        const fallback =
          request.place.kind === "replace"
            ? "作品の再生に失敗しました"
            : "キューへの追加に失敗しました";
        toast.error(apiErrorMessage(error, fallback));
      }),
    [service, toast],
  );

  const playWork = useCallback(
    async (work: PlayableWork) => {
      if (work.status !== "ok") return;
      await enqueue({
        items: { kind: "works", works: [{ workId: work.id }] },
        place: { kind: "replace", start: { kind: "head" } },
      });
    },
    [enqueue],
  );
  const resumeWork = useCallback(
    async (work: PlayableWork) => {
      if (work.status !== "ok") return;
      await enqueue({
        items: { kind: "works", works: [{ workId: work.id }] },
        place: { kind: "replace", start: { kind: "resume" } },
      });
    },
    [enqueue],
  );
  /** 作品ページのトラック行。今のまとまりにあればそこへ移り、無ければ作品まるごとで置き換える */
  const playTrack = useCallback(
    async (work: PlayableWork, trackId: string) => {
      if (work.status !== "ok") return;
      await enqueue({
        items: { kind: "works", works: [{ workId: work.id }] },
        place: { kind: "replace", start: { kind: "track", trackId } },
      });
    },
    [enqueue],
  );
  const enqueueWorks = useCallback(
    async (works: readonly PlayableWork[], at: InsertAt) => {
      const playable = works.filter((work) => work.status === "ok");
      if (playable.length === 0) return;
      await enqueue({
        items: { kind: "works", works: playable.map((work) => ({ workId: work.id })) },
        place: { kind: "insert", at },
      });
    },
    [enqueue],
  );
  const enqueueTrack = useCallback(
    (workId: string, trackId: string, at: InsertAt) =>
      enqueue({ items: { kind: "track", workId, trackId }, place: { kind: "insert", at } }),
    [enqueue],
  );

  return useMemo(
    () => ({ playWork, resumeWork, playTrack, enqueueWorks, enqueueTrack }),
    [playWork, resumeWork, playTrack, enqueueWorks, enqueueTrack],
  );
}
