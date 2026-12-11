import { useCallback, useMemo } from "react";
import type { ItemRef, Work } from "@mimimilli/shared";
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
  /** 作品まるごと・トラックの参照の列を at へ足す。再生は始めない */
  const enqueueRefs = useCallback(
    async (refs: readonly ItemRef[], at: InsertAt) => {
      if (refs.length === 0) return;
      await enqueue({ items: refs, place: { kind: "insert", at } });
    },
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
      enqueueRefs,
      playFiles,
    }),
    [playWork, resumeWork, playTrack, enqueueRefs, playFiles],
  );
}
