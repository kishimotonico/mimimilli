// 再生サービスの出来事を、server への記録・キャッシュと MediaSession の表示へつなぐ関数。
import { hashKey, type QueryClient } from "@tanstack/react-query";
import type { ResumeState, Work } from "@mimimilli/shared";
import {
  getCoverImageUrl,
  recordCompletion,
  saveResumePosition,
  sendCompletionOnPageHide,
  sendLastPlayedOnPageHide,
  sendResumePositionOnPageHide,
  updateLastPlayed,
} from "../../entities/work/api";
import { selectNowPlaying } from "../../entities/player/model/nowPlaying";
import { WORK_QUERY_KEYS } from "../../entities/work/queryKeys";
import {
  markWorkDetailStaleAfterResumeSave,
  updateCachesAfterCompletion,
  updateCachesAfterLastPlayed,
  updateCachesAfterResumeSave,
} from "../../entities/work/model/workCacheUpdates";
import type { DescribeEntry } from "../../entities/player/model/playbackMediaSession";
import type { Apply } from "../../entities/player/model/playbackRecorder";
import type { RecordWrite } from "../../entities/player/model/recordPolicy";

const ARTWORK_WIDTH = 512;

/**
 * 記録を1件 server へ書き、成功したらキャッシュへの反映を返す関数を作る。
 * 詳細の続きからには server に残った値（応答）を入れる。応答は届く順が入れ替わるので、
 * server がその続きからを決めた時刻が、すでに入れたものより古い応答は入れない
 */
export function createRecordWriter(
  queryClient: QueryClient,
): (write: RecordWrite, signal: AbortSignal) => Promise<Apply> {
  /** 作品ごとの、キャッシュへ入れた続きからを server が決めた時刻 */
  const appliedResumeAt = new Map<string, string>();
  /** 応答が入れたものより古くなければ控えて true */
  const isLatest = (workId: string, { resumeRecordedAt }: ResumeState) => {
    const applied = appliedResumeAt.get(workId);
    if (resumeRecordedAt === null) return applied === undefined;
    if (applied !== undefined && resumeRecordedAt < applied) return false;
    appliedResumeAt.set(workId, resumeRecordedAt);
    return true;
  };

  return (write, signal) => {
    const { workId, at } = write;
    switch (write.type) {
      case "lastPlayed":
        return updateLastPlayed(workId, { at }, signal).then(
          (lastPlayedAt) => () => updateCachesAfterLastPlayed(queryClient, workId, lastPlayedAt),
        );
      case "resume":
        return saveResumePosition(workId, { ...write.resume, at }, signal).then((saved) => () => {
          if (!isLatest(workId, saved)) return;
          // 5秒ごとの保存で詳細を差し替えると、再生中に作品ページ全体が描き直される
          if (write.reason === "interval") {
            return markWorkDetailStaleAfterResumeSave(queryClient, workId);
          }
          updateCachesAfterResumeSave(queryClient, workId, saved.resume);
        });
      case "completed":
        return recordCompletion(workId, { at }, signal).then(
          ({ lastCompletedAt, ...saved }) =>
            () =>
              updateCachesAfterCompletion(
                queryClient,
                workId,
                isLatest(workId, saved)
                  ? { lastCompletedAt, resume: saved.resume }
                  : { lastCompletedAt },
              ),
        );
    }
  };
}

/** 閉じる間際の書き込みを1件、keepalive で送る。本文の `at` は書き込みを決めた時刻のまま */
export function sendRecordOnPageHide(write: RecordWrite): void {
  switch (write.type) {
    case "resume":
      return sendResumePositionOnPageHide(write.workId, { ...write.resume, at: write.at });
    case "completed":
      return sendCompletionOnPageHide(write.workId, { at: write.at });
    case "lastPlayed":
      return sendLastPlayedOnPageHide(write.workId, { at: write.at });
  }
}

/** pagehide の処理。再生サービスの flush が投げても、記録係が持っている書き込みは送る */
export function createPageHideHandler(
  service: { flush: (reason: "pagehide") => void },
  recorder: { flushOnPageHide: () => void },
): () => void {
  return () => {
    try {
      service.flush("pagehide");
    } finally {
      recorder.flushOnPageHide();
    }
  };
}

/** 今の作品の詳細が届いた・書き換わったときに refresh を呼ぶ。戻り値で外す */
export function watchWorkDescription(
  queryClient: QueryClient,
): (workId: string, refresh: () => void) => () => void {
  return (workId, refresh) => {
    const key = WORK_QUERY_KEYS.detail(workId);
    return queryClient.getQueryCache().subscribe((event) => {
      if (
        event.type === "updated" &&
        event.action.type === "success" &&
        event.query.queryHash === hashKey(key)
      ) {
        refresh();
      }
    });
  };
}

/** MediaSession のメタデータ。作品名・サークル・カバーは詳細キャッシュから引く */
export function describeEntry(queryClient: QueryClient): DescribeEntry {
  return (playing) => {
    const now = selectNowPlaying(
      playing,
      playing.workId === null
        ? null
        : queryClient.getQueryData<Work>(WORK_QUERY_KEYS.detail(playing.workId)),
    );
    if (!now) return { title: playing.title };
    if (now.kind === "file") return { title: now.trackTitle };
    return {
      title: now.trackTitle,
      artist: now.circleName ?? "",
      album: now.workTitle,
      artwork:
        now.coverVersion === null || now.workId === null
          ? []
          : [{ src: getCoverImageUrl(now.workId, now.coverVersion, ARTWORK_WIDTH) }],
    };
  };
}
