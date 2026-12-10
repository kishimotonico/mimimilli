import { selectDefaultVariant, type Work } from "@mimimilli/shared";
import { usePlaybackService } from "../../../entities/player/model/PlaybackServiceProvider";
import { usePlayWork } from "../../../entities/player/model/usePlayWork";
import { computeResumeProgressRatio } from "../../../entities/work/resumeProgress";
import { formatTime } from "../../../shared/lib/format";

/** 作品ページと右ペインが共有する、再生まわりの導出値と操作。 */
export function useWorkPlayback(
  work: Work,
  playingTrackId: string | null,
  isPlaybackActive: boolean | undefined,
) {
  const variant = selectDefaultVariant(work.variants, work.defaultVariantId);
  const tracks = variant?.tracks ?? [];
  const resumeVariant = work.resume
    ? work.variants.find((candidate) => candidate.id === work.resume?.variantId)
    : null;
  const resumeTrack = work.resume
    ? (resumeVariant?.tracks.find((candidate) => candidate.id === work.resume?.trackId) ?? null)
    : null;
  const hasResume = work.resume !== null && work.resume.offsetSec > 0 && resumeTrack !== null;
  // playingTrackId は呼び出し側で「表示中の作品と再生中の作品が一致するときだけ値を渡す」
  // ガードがかかっている（一致しなければ null）ため、非 null はそのまま「この作品がロード中」を意味する。
  const isLoaded = playingTrackId !== null;
  const { togglePlay } = usePlaybackService();
  const { playWork, resumeWork, playTrack, enqueueWorks, enqueueTrack } = usePlayWork();

  return {
    tracks,
    isPlayable: work.status === "ok",
    hasResume,
    resumeTime: formatTime(work.resume?.offsetSec ?? 0) ?? "0:00",
    resumeTrackId: variant?.id === work.resume?.variantId ? (work.resume?.trackId ?? null) : null,
    resumeOffsetSec: work.resume?.offsetSec ?? 0,
    resumeProgressRatio: hasResume ? computeResumeProgressRatio(work) : null,
    isLoaded,
    isPlaying: isLoaded && Boolean(isPlaybackActive),
    togglePlay,
    resume: () => void resumeWork(work),
    playFromStart: () => void playWork(work),
    playTrack: (trackId: string) => void playTrack(work, trackId),
    enqueueWork: (at: "next" | "end") => void enqueueWorks([work], at),
    enqueueTrack: (trackId: string, at: "next" | "end") => {
      const track = tracks.find((candidate) => candidate.id === trackId);
      if (!track) return;
      void enqueueTrack(
        { workId: work.id, trackId, title: track.title, workTitle: work.title },
        at,
      );
    },
  };
}

export type WorkPlayback = ReturnType<typeof useWorkPlayback>;
