// 再生サービスの組み立て。タブに1つ。queryClient を使う聞き手（記録係・表示の写し・MediaSession）と、
// ページを閉じるときの続きからをここでつなぐ。
import type { QueryClient } from "@tanstack/react-query";
import type { createStore } from "jotai";
import type { Work } from "@mimimilli/shared";
import { ApiRequestError } from "../../shared/api/http";
import { apiErrorMessage } from "../../shared/lib/apiError";
import {
  prepareWorkPlayback,
  sendCompletionOnPageHide,
  sendLastPlayedOnPageHide,
  sendResumePositionOnPageHide,
} from "../../entities/work/api";
import { WORK_QUERY_KEYS } from "../../entities/work/queryKeys";
import { workDetailQueryOptions } from "../../entities/work/workDetailQueryOptions";
import { updateCachesAfterPlaybackPrepared } from "../../entities/work/model/workCacheUpdates";
import { createAudioEngine } from "../../entities/player/model/audioEngine";
import { audioUrlOf } from "../../entities/player/model/audioUrl";
import {
  hasSamePlaybackFacts,
  preparedWorkOf,
} from "../../entities/player/model/preparationLedger";
import { bindMediaSession } from "../../entities/player/model/playbackMediaSession";
import { createPlaybackRecorder } from "../../entities/player/model/playbackRecorder";
import {
  createPlaybackService,
  type PlaybackService,
} from "../../entities/player/model/playbackService";
import {
  loadPlayQueue,
  persistPlayQueueOnChange,
} from "../../entities/player/model/playQueueStorage";
import {
  loadPlayerPlaybackPrefs,
  persistPlaybackPrefsOnChange,
} from "../../entities/player/model/playerPlaybackPrefs";
import { appStore } from "./appStore";
import { bindPlayerAtoms } from "./bindPlayerAtoms";
import { describeEntry, watchWorkDescription, writeRecord } from "./playbackRecords";
import { queryClient } from "./queryClient";

type JotaiStore = ReturnType<typeof createStore>;

const TICK_INTERVAL_MS = 5000;
/** キューへ入れる展開用に、直近に取った詳細を使い回す時間 */
const DETAIL_STALE_MS = 30_000;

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
    const prepared = preparedWorkOf(service.getState().preparations, workId);
    const work = event.query.state.data as Work | undefined;
    if (!prepared || !work) return;
    if (!hasSamePlaybackFacts(prepared, work)) service.workChanged(workId);
  });
}

export interface AppPlayback {
  service: PlaybackService;
  /** 続きからを書いてから、聞き手・購読・listener を外し、音を止める */
  dispose: () => void;
}

export function assembleAppPlayback(queryClient: QueryClient, store: JotaiStore): AppPlayback {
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
      updateCachesAfterPlaybackPrepared(queryClient, work);
      return work;
    },
    loadWorkDetail: (workId) =>
      queryClient.fetchQuery({ ...workDetailQueryOptions(workId), staleTime: DETAIL_STALE_MS }),
    classifyPrepareError,
    newId: createEntryId(),
    settings: loadPlayerPlaybackPrefs(),
    tickIntervalMs: TICK_INTERVAL_MS,
  });
  const restored = loadPlayQueue();
  if (restored) service.restore(restored.queue, restored.positionSec);
  const recorder = createPlaybackRecorder({
    write: (write, signal) => writeRecord(queryClient, write, signal),
    writeOnPageHide: (write) => {
      switch (write.type) {
        case "resume":
          return sendResumePositionOnPageHide(write.workId, write.resume);
        case "completed":
          return sendCompletionOnPageHide(write.workId);
        case "lastPlayed":
          return sendLastPlayedOnPageHide(write.workId);
      }
    },
  });
  const onPageHide = () => {
    service.flush("pagehide");
    recorder.flushOnPageHide();
  };
  const mediaSession = supportedMediaSession();
  const unbinds = [
    service.subscribeEvents((event) => recorder.record(event)),
    service.registerDrain(recorder.drain),
    service.registerReset(recorder.reset),
    persistPlaybackPrefsOnChange(service),
    persistPlayQueueOnChange(service),
    bindPlayerAtoms(service, store),
    watchWorkChanges(service, queryClient),
    mediaSession
      ? bindMediaSession(
          service,
          mediaSession,
          describeEntry(queryClient),
          watchWorkDescription(queryClient),
        )
      : null,
  ];
  window.addEventListener("pagehide", onPageHide);
  return {
    service,
    dispose() {
      service.flush("flush");
      window.removeEventListener("pagehide", onPageHide);
      for (const unbind of unbinds) unbind?.();
      service.destroy();
    },
  };
}

// 開発中にこのモジュールが評価し直されたら、前の組み立てを畳んで二重に鳴らさない。
// Vite は境界でない module の dispose を呼ばないので、hot.data に前の組み立てを控える
(import.meta.hot?.data.appPlayback as AppPlayback | undefined)?.dispose();

/** タブに1つの再生サービス。描画中に store へ書かないよう、評価したときに組み立てる */
const appPlayback = assembleAppPlayback(queryClient, appStore);
if (import.meta.hot) import.meta.hot.data.appPlayback = appPlayback;

export const appPlaybackService: PlaybackService = appPlayback.service;
