// 再生サービスの組み立て。タブに1つ。queryClient を使う聞き手（記録係・表示の写し・MediaSession）と、
// ページを閉じるときの続きからをここでつなぐ。
import type { QueryClient } from "@tanstack/react-query";
import { createStore } from "jotai";
import type { Work } from "@mimimilli/shared";
import { ApiRequestError } from "../../shared/api/http";
import { apiErrorMessage } from "../../shared/lib/apiError";
import {
  getCoverImageUrl,
  prepareWorkPlayback,
  recordCompletion,
  saveResumePosition,
  sendResumePositionOnPageHide,
  updateLastPlayed,
} from "../../entities/work/api";
import { getCircleName } from "../../entities/work/model";
import { WORK_QUERY_KEYS } from "../../entities/work/queryKeys";
import {
  markWorkDetailStaleAfterResumeSave,
  updateCachesAfterCompletion,
  updateCachesAfterLastPlayed,
  updateCachesAfterPlaybackPrepared,
  updateCachesAfterResumeSave,
} from "../../entities/work/model/workCacheUpdates";
import { createAudioEngine } from "../../entities/player/model/audioEngine";
import { audioUrlOf } from "../../entities/player/model/audioUrl";
import { hasSamePlaybackFacts } from "../../entities/player/model/entryResolution";
import {
  bindMediaSession,
  type DescribeEntry,
} from "../../entities/player/model/playbackMediaSession";
import { createPlaybackRecorder } from "../../entities/player/model/playbackRecorder";
import {
  createPlaybackService,
  type PlaybackService,
} from "../../entities/player/model/playbackService";
import {
  loadPlayerPlaybackPrefs,
  persistPlaybackPrefsOnChange,
} from "../../entities/player/model/playerPlaybackPrefs";
import type { RecordWrite } from "../../entities/player/model/recordPolicy";
import { bindPlayerAtoms } from "./bindPlayerAtoms";
import { queryClient } from "./queryClient";

type JotaiStore = ReturnType<typeof createStore>;

const TICK_INTERVAL_MS = 5000;
const ARTWORK_WIDTH = 512;

function createEntryId(): () => string {
  const prefix = Math.random().toString(36).slice(2, 8);
  let count = 0;
  return () => `${prefix}-${(count += 1).toString(36)}`;
}

function classifyPrepareError(error: unknown) {
  return {
    reason: error instanceof ApiRequestError && error.status === 404 ? "unavailable" : "network",
    message: apiErrorMessage(error, "作品の再生準備に失敗しました"),
  } as const;
}

function writeRecord(queryClient: QueryClient, write: RecordWrite): Promise<void> {
  switch (write.type) {
    case "lastPlayed":
      return updateLastPlayed(write.workId).then((lastPlayedAt) =>
        updateCachesAfterLastPlayed(queryClient, write.workId, lastPlayedAt),
      );
    case "resume":
      return saveResumePosition(write.workId, write.resume).then(() => {
        // 5秒ごとの保存で詳細を差し替えると、再生中に作品ページ全体が描き直される
        if (write.reason === "interval") {
          return markWorkDetailStaleAfterResumeSave(queryClient, write.workId);
        }
        updateCachesAfterResumeSave(queryClient, write.workId, write.resume);
      });
    case "completed":
      return recordCompletion(write.workId).then((lastCompletedAt) =>
        updateCachesAfterCompletion(queryClient, write.workId, lastCompletedAt),
      );
  }
}

function describeEntry(queryClient: QueryClient): DescribeEntry {
  return (entry, trackTitle) => {
    if (entry.kind === "file") return { title: entry.label.title };
    const work = queryClient.getQueryData<Work>(WORK_QUERY_KEYS.detail(entry.workId));
    return {
      title: trackTitle ?? entry.label.title,
      artist: work ? (getCircleName(work) ?? "") : "",
      album: work?.title ?? entry.label.workTitle,
      artwork: work?.cover
        ? [{ src: getCoverImageUrl(work.id, work.cover.version, ARTWORK_WIDTH) }]
        : [],
    };
  };
}

function supportedMediaSession(): MediaSession | null {
  if (!("mediaSession" in navigator) || typeof MediaMetadata === "undefined") return null;
  return navigator.mediaSession;
}

/** 作品のトラック・構成が詳細キャッシュで変わったら、準備の結果を捨てさせる */
function watchWorkChanges(service: PlaybackService, queryClient: QueryClient): () => void {
  return queryClient.getQueryCache().subscribe((event) => {
    if (event.type !== "updated") return;
    const [root, workId] = event.query.queryKey;
    if (event.query.queryKey.length !== 2 || root !== WORK_QUERY_KEYS.allDetails()[0]) return;
    if (typeof workId !== "string") return;
    const preparation = service.getState().preparations[workId];
    const work = event.query.state.data as Work | undefined;
    if (preparation?.status !== "ready" || !work) return;
    if (!hasSamePlaybackFacts(preparation.work, work)) {
      service.dispatch({ type: "workChanged", workId });
    }
  });
}

export function assembleAppPlayback(queryClient: QueryClient, store: JotaiStore): PlaybackService {
  const service = createPlaybackService({
    createEngine: (callbacks, settings) => {
      const engine = createAudioEngine(settings.volume, callbacks);
      engine.setPlaybackRate(settings.playbackRate);
      engine.setChannelSwap(settings.channelSwap);
      return engine;
    },
    audioUrlOf,
    prepareWork: async (workId) => {
      const work = await prepareWorkPlayback(workId);
      await updateCachesAfterPlaybackPrepared(queryClient, work);
      return work;
    },
    classifyPrepareError,
    newId: createEntryId(),
    settings: loadPlayerPlaybackPrefs(),
    tickIntervalMs: TICK_INTERVAL_MS,
  });
  const recorder = createPlaybackRecorder({
    write: (write) => writeRecord(queryClient, write),
    writeOnPageHide: (write) => {
      if (write.type === "resume") sendResumePositionOnPageHide(write.workId, write.resume);
    },
  });
  service.subscribeEvents((event) => recorder.record(event));
  service.registerDrain(recorder.drain);
  persistPlaybackPrefsOnChange(service);
  bindPlayerAtoms(service, store, queryClient);
  watchWorkChanges(service, queryClient);
  const mediaSession = supportedMediaSession();
  if (mediaSession) bindMediaSession(service, mediaSession, describeEntry(queryClient));
  window.addEventListener("pagehide", () => service.flush("pagehide"));
  return service;
}

/** Providers の Jotai の store。再生の表示 atom をサービスから書くため、アプリで1つに決める */
export const appStore = createStore();

let appPlaybackService: PlaybackService | null = null;

/** タブに1つの再生サービス。最初に呼ばれたときに組み立てる */
export function getAppPlaybackService(): PlaybackService {
  appPlaybackService ??= assembleAppPlayback(queryClient, appStore);
  return appPlaybackService;
}
