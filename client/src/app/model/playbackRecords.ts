// 再生サービスの出来事を、server への記録・キャッシュと MediaSession の表示へつなぐ関数。
import { hashKey, type QueryClient } from "@tanstack/react-query";
import type { Work } from "@mimimilli/shared";
import {
  getCoverImageUrl,
  recordCompletion,
  saveResumePosition,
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

/** 記録を1件 server へ書き、成功したらキャッシュへの反映を返す */
export function writeRecord(
  queryClient: QueryClient,
  write: RecordWrite,
  signal: AbortSignal,
): Promise<Apply> {
  switch (write.type) {
    case "lastPlayed":
      return updateLastPlayed(write.workId, signal).then(
        (lastPlayedAt) => () =>
          updateCachesAfterLastPlayed(queryClient, write.workId, lastPlayedAt),
      );
    case "resume":
      return saveResumePosition(write.workId, write.resume, signal).then(() => () => {
        // 5秒ごとの保存で詳細を差し替えると、再生中に作品ページ全体が描き直される
        if (write.reason === "interval") {
          return markWorkDetailStaleAfterResumeSave(queryClient, write.workId);
        }
        updateCachesAfterResumeSave(queryClient, write.workId, write.resume);
      });
    case "completed":
      return recordCompletion(write.workId, signal).then(
        (lastCompletedAt) => () =>
          updateCachesAfterCompletion(queryClient, write.workId, lastCompletedAt),
      );
  }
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
