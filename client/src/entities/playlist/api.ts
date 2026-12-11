// playlist entity の API（ADR-0053「API」）。

import {
  deleteParsed,
  getParsed,
  patchParsed,
  postParsed,
  postVoid,
  putParsed,
} from "../../shared/api/http";
import {
  playlistContainingResultSchema,
  type PlaylistItemsMove,
  type PlaylistItemsRestore,
  playlistCreateResultSchema,
  playlistContentsSchema,
  playlistDetailSchema,
  playlistItemsAddResultSchema,
  playlistItemsRemoveResultSchema,
  playlistListSchema,
  playlistSchema,
  playlistSnapshotSchema,
  type Playlist,
  type PlaylistContaining,
  type PlaylistItemsAdd,
  type PlaylistItemsAddResult,
  type PlaylistItemsRemove,
  type PlaylistItemsRemoveResult,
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

/** 末尾へ足す。catalog に無いものは弾かれ、数が skippedCount で返る */
export function addPlaylistItems(
  id: string,
  items: PlaylistItemsAdd["items"],
): Promise<PlaylistItemsAddResult> {
  return postParsed(playlistItemsAddResultSchema, `${playlistPath(id)}/items`, {
    items,
    before: null,
  } satisfies PlaylistItemsAdd);
}

/** 外した項目を返す。足した直後の取り消しは、返ってきた itemIds を渡す */
export function removePlaylistItems(
  id: string,
  itemIds: string[],
): Promise<PlaylistItemsRemoveResult> {
  return postParsed(playlistItemsRemoveResultSchema, `${playlistPath(id)}/items/remove`, {
    itemIds,
  } satisfies PlaylistItemsRemove);
}

/** これらの作品（または missing の全作品）を指す項目を持つプレイリストの数 */
export async function countPlaylistsContaining(
  target: PlaylistContaining,
  options?: { signal?: AbortSignal },
): Promise<number> {
  const { playlistCount } = await postParsed(
    playlistContainingResultSchema,
    "/playlists/containing",
    target,
    options,
  );
  return playlistCount;
}

/** itemIds を、今の並びの順を保ったまま before の前（null は末尾）へ動かす */
export function movePlaylistItems(id: string, body: PlaylistItemsMove): Promise<void> {
  return postVoid(`${playlistPath(id)}/items/move`, body);
}

/** 外した項目（removePlaylistItems の応答の removed）を元の位置へ戻す */
export function restorePlaylistItems(id: string, body: PlaylistItemsRestore): Promise<void> {
  return postVoid(`${playlistPath(id)}/items/restore`, body);
}
