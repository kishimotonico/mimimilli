import { useCallback, useMemo } from "react";
import type { Work } from "@mimimilli/shared";
import type { InsertAt } from "./playbackIO";
import type { WorkStart } from "./queue";
import { playFilesRequest, type PlaybackFile, startWorkAt } from "./queueRequest";
import { useEnqueueRequest } from "./useEnqueueRequest";

export interface PlayableWork {
  id: string;
  status: Work["status"];
}

/** 画面からキューへ入れる入口。どれも service.enqueue を通し、失敗したらトーストで知らせる */
export function usePlayWork() {
  const enqueue = useEnqueueRequest();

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
    async (workIds: readonly string[], at: InsertAt) => {
      if (workIds.length === 0) return;
      await enqueue({
        items: workIds.map((workId) => ({ kind: "work", workId })),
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
