import type { Work } from "../../work/model";
import type { PlaybackTrack } from "./trackTime";

export interface ResumePlayback {
  playlistId: string;
  tracks: PlaybackTrack[];
  trackIndex: number;
  /** トラック相対の再開位置。 */
  positionSec: number;
}

/** 作品の保存済み再開位置を、再生開始に使うプレイリスト・トラック・位置へ解決する。 */
export function resolveResume(work: Work): ResumePlayback | null {
  const defaultPlaylist =
    work.playlists.find((candidate) => candidate.id === work.defaultPlaylistId) ??
    work.playlists[0];
  const persisted = work.resume;
  const persistedPlaylist = persisted
    ? work.playlists.find((candidate) => candidate.id === persisted.playlistId)
    : undefined;
  const persistedTrackIndex =
    persisted && persistedPlaylist
      ? persistedPlaylist.tracks.findIndex((candidate) => candidate.id === persisted.trackId)
      : -1;
  const hasValidResume =
    persisted !== null && persistedPlaylist !== undefined && persistedTrackIndex >= 0;
  const playlist = hasValidResume ? persistedPlaylist : defaultPlaylist;
  if (!playlist || playlist.tracks.length === 0) return null;

  return {
    playlistId: playlist.id,
    tracks: playlist.tracks,
    trackIndex: hasValidResume ? persistedTrackIndex : 0,
    positionSec: hasValidResume ? persisted.offsetSec : 0,
  };
}
