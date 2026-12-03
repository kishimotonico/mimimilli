import { getDefaultPlaylistTrackCount, toWorkListItem, type Work } from "@mimimilli/shared";
import { usePlayWork } from "../../../../entities/player/model/usePlayWork";
import { usePlayerActions } from "../../../../entities/player/model/usePlayerActions";
import { useRootFolder } from "../../../../entities/settings/useSettingsQuery";
import { computeResumeProgressRatio } from "../../../../entities/work/resumeProgress";
import { formatTime } from "../../../../shared/lib/format";

/** 作品ページと右ペインが共有する、再生まわりの導出値と操作。 */
export function useWorkPlayback(
  work: Work,
  playingTrackIndex: number | null,
  isPlaybackActive: boolean | undefined,
) {
  const playlist = work.playlists.find((p) => p.id === work.defaultPlaylistId) ?? work.playlists[0];
  const tracks = playlist?.tracks ?? [];
  const resumePlaylist = work.resume
    ? work.playlists.find((candidate) => candidate.id === work.resume?.playlistId)
    : null;
  const resumeTrack = work.resume
    ? (resumePlaylist?.tracks.find((candidate) => candidate.id === work.resume?.trackId) ?? null)
    : null;
  const hasResume = work.resume !== null && work.resume.offsetSec > 0 && resumeTrack !== null;
  // playingTrackIndexは呼び出し側で「表示中の作品と再生中の作品が一致するときだけ値を渡す」
  // ガードがかかっている（一致しなければnull）ため、非nullはそのまま「この作品がロード中」を意味する。
  // isPlaybackActiveはそのガードが無いのでisLoadedと組み合わせて初めて「この作品が実際に再生中」になる。
  const isLoaded = playingTrackIndex !== null;
  const { togglePlay } = usePlayerActions();
  const { playWork, resumeWork } = usePlayWork();
  const rootFolder = useRootFolder();

  return {
    tracks,
    isPlayable: work.status === "ok",
    hasResume,
    resumeTime: formatTime(work.resume?.offsetSec ?? 0) ?? "0:00",
    resumeTrackId: playlist?.id === work.resume?.playlistId ? (work.resume?.trackId ?? null) : null,
    resumeOffsetSec: work.resume?.offsetSec ?? 0,
    resumeProgressRatio: hasResume ? computeResumeProgressRatio(work) : null,
    isLoaded,
    isPlaying: isLoaded && Boolean(isPlaybackActive),
    rootFolder,
    togglePlay,
    resume: () => resumeWork(work),
    play: (trackIndex: number) =>
      playWork(
        toWorkListItem({ ...work, trackCount: getDefaultPlaylistTrackCount(work) }, rootFolder),
        trackIndex,
      ),
  };
}

export type WorkPlayback = ReturnType<typeof useWorkPlayback>;
