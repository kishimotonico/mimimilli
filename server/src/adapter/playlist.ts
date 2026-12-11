import type {
  ItemRef,
  Playlist,
  PlaylistDeleted,
  PlaylistDetail,
  PlaylistItemsRemoveResult,
  PlaylistPatch,
} from "@mimimilli/shared";
import type { ItemPlacementError } from "../core/playlistOrder.ts";

/** 並び・ピン留めと非表示の規則は core/playlistOrder に従う */
export interface PlaylistAdapter {
  /** position の昇順。非表示のものも含む */
  listPlaylists(): Promise<Playlist[]>;
  getPlaylist(id: string): Promise<PlaylistDetail | null>;
  /** ID が既にあれば null */
  createPlaylist(input: PlaylistInsert): Promise<PlaylistDetail | null>;
  /** 読み出しと書き込みを1回の中で行う。行が無ければ null */
  updatePlaylist(id: string, patch: PlaylistPatch): Promise<PlaylistUpdateResult | null>;
  /** 全件の順序を置き換える。今の集合と過不足があれば null */
  reorderPlaylists(ids: readonly string[]): Promise<Playlist[] | null>;
  /** ほかの行の position は詰めない。行が無ければ null */
  deletePlaylist(id: string): Promise<PlaylistDeleted | null>;
  /** 1件でも足したら lastAddedAt を now にする */
  addPlaylistItems(
    id: string,
    refs: readonly ItemRef[],
    before: string | null,
    now: string,
  ): Promise<PlaylistItemsEdit<{ itemIds: string[] }>>;
  movePlaylistItems(
    id: string,
    itemIds: readonly string[],
    before: string | null,
  ): Promise<PlaylistItemsEdit<null>>;
  /** プレイリストが無ければ null */
  removePlaylistItems(
    id: string,
    itemIds: readonly string[],
  ): Promise<PlaylistItemsRemoveResult | null>;
  /** 参照ごとに、catalog に作品（トラックの参照はその作品のトラック）があるか。要求と同じ順 */
  itemRefsInCatalog(refs: readonly ItemRef[]): Promise<boolean[]>;
}

export interface PlaylistInsert {
  id: string;
  name: string;
  /** catalog で確かめ済みの参照 */
  items: readonly ItemRef[];
  position?: number;
  pinned: boolean;
  hidden: boolean;
  createdAt: string;
  lastAddedAt: string | null;
}

export type PlaylistUpdateResult = { row: Playlist } | { error: "pinned_hidden" };

export type PlaylistItemsEdit<T> = { ok: T } | { error: "playlist_not_found" | ItemPlacementError };
