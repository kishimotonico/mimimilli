import type { Work } from "@mimimilli/shared";
import { getCircleName } from "../../work/model";
import { hasNextEntry, type PlaybackState } from "./playbackState";
import type { PlayingTrack } from "./playerCoreState";

/** キューに項目があればいつも前へ移れる。次へは、鳴らせる項目が後ろにあるときだけ */
export function selectNavigation(state: PlaybackState): { canPrev: boolean; canNext: boolean } {
  const active = state.queue.cursorId !== null;
  return { canPrev: active, canNext: active && hasNextEntry(state) };
}

/** 「いま再生中」。項目の控えに、詳細キャッシュから引いた作品とトラックを重ねる */
export interface NowPlaying {
  kind: "track" | "file";
  workId: string | null;
  trackId: string | null;
  file: string | null;
  workTitle: string;
  trackTitle: string;
  circleName: string | null;
  /** カバーの版。詳細キャッシュに無い間は項目の控え */
  coverVersion: string | null;
  /** 詳細キャッシュに作品があるときだけ */
  work: Work | null;
  canNext: boolean;
}

export function selectNowPlaying(
  playing: PlayingTrack | null,
  work: Work | null | undefined,
): NowPlaying | null {
  if (!playing) return null;
  if (playing.workId === null) {
    return {
      kind: "file",
      workId: null,
      trackId: null,
      file: playing.file,
      workTitle: playing.workTitle,
      trackTitle: playing.title,
      circleName: null,
      coverVersion: null,
      work: null,
      canNext: playing.canNext,
    };
  }
  const cached = work?.id === playing.workId ? work : null;
  const cachedTrack = cached?.variants
    .flatMap((variant) => variant.tracks)
    .find((track) => track.id === playing.trackId);
  return {
    kind: "track",
    workId: playing.workId,
    trackId: playing.trackId,
    file: playing.file,
    workTitle: cached?.title ?? playing.workTitle,
    trackTitle: cachedTrack?.title ?? playing.title,
    circleName: cached ? getCircleName(cached) : null,
    coverVersion: cached ? (cached.cover?.version ?? null) : playing.coverVersion,
    work: cached,
    canNext: playing.canNext,
  };
}
