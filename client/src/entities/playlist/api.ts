// playlist entity の API（ADR-0053「API」）。

import { deleteParsed, getParsed, patchParsed, postParsed, putParsed } from "../../shared/api/http";
import {
  playlistCreateResultSchema,
  playlistContentsSchema,
  playlistDetailSchema,
  playlistListSchema,
  playlistSchema,
  playlistSnapshotSchema,
  type Playlist,
  type PlaylistCreate,
  type PlaylistCreateResult,
  type PlaylistContents,
  type PlaylistDetail,
  type PlaylistOrder,
  type PlaylistPatch,
  type PlaylistSnapshot,
} from "@mimimilli/shared";

const playlistPath = (id: string) => `/playlists/${encodeURIComponent(id)}`;

/** position の昇順。非表示のものも含む */
export function listPlaylists(options?: { signal?: AbortSignal }): Promise<Playlist[]> {
  return getParsed(playlistListSchema, "/playlists", options);
}

export function getPlaylist(
  id: string,
  options?: { signal?: AbortSignal },
): Promise<PlaylistContents> {
  return getParsed(playlistContentsSchema, playlistPath(id), options);
}

export function createPlaylist(data: PlaylistCreate): Promise<PlaylistCreateResult> {
  return postParsed(playlistCreateResultSchema, "/playlists", data);
}

export function updatePlaylist(id: string, patch: PlaylistPatch): Promise<Playlist> {
  return patchParsed(playlistSchema, playlistPath(id), patch);
}

/** 消したときの行と項目を返す。取り消しはこれをそのまま restorePlaylist へ送る */
export function deletePlaylist(id: string): Promise<PlaylistSnapshot> {
  return deleteParsed(playlistSnapshotSchema, playlistPath(id));
}

export function restorePlaylist(snapshot: PlaylistSnapshot): Promise<PlaylistDetail> {
  return postParsed(playlistDetailSchema, "/playlists/restore", snapshot);
}

/** 非表示のものも含む全件の ID を、新しい position の順に送る */
export function reorderPlaylists(ids: string[]): Promise<Playlist[]> {
  return putParsed(playlistListSchema, "/playlists/order", { ids } satisfies PlaylistOrder);
}
