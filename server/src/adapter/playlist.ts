import type {
  ItemRef,
  Playlist,
  PlaylistContents,
  PlaylistCreateResult,
  PlaylistDetail,
  PlaylistItemsAddResult,
  PlaylistItemsRemoveResult,
  PlaylistPatch,
  PlaylistSnapshot,
  RemovedPlaylistItem,
} from "@mimimilli/shared";
import type { ItemPlacementError } from "../core/playlistOrder.ts";

/**
 * 並び・ピン留めと非表示の規則は core/playlistOrder に従う。
 * 新しく足す（createPlaylist・addPlaylistItems）ときは、catalog に作品（トラックの参照はその作品のトラック）が
 * ある参照だけを、確かめと書き込みの間に他の要求を挟まずに入れる。戻す（restore）ときは確かめない
 */
export interface PlaylistAdapter {
  /** position の昇順。非表示のものも含む */
  listPlaylists(): Promise<Playlist[]>;
  /** 項目ごとに作品・トラックの事実を付けて返す。作品は1回のまとめ読みで引く */
  getPlaylist(id: string): Promise<PlaylistContents | null>;
  /** ID を採番して末尾に作る。入った項目があれば lastAddedAt は now */
  createPlaylist(
    name: string,
    refs: readonly ItemRef[],
    now: string,
  ): Promise<PlaylistCreateResult>;
  /** 消したときの行と項目を、日時・項目 ID ごと戻す。position が埋まっていればその位置以降を後ろへ送る */
  restorePlaylist(
    snapshot: PlaylistSnapshot,
  ): Promise<{ ok: PlaylistDetail } | { error: "playlist_exists" | "item_exists" }>;
  /** 読み出しと書き込みを1回の中で行う。行が無ければ null */
  updatePlaylist(id: string, patch: PlaylistPatch): Promise<PlaylistUpdateResult | null>;
  /** 全件の順序を置き換える。今の集合と過不足があれば null */
  reorderPlaylists(ids: readonly string[]): Promise<Playlist[] | null>;
  /** ほかの行の position は詰めない。行が無ければ null */
  deletePlaylist(id: string): Promise<PlaylistSnapshot | null>;
  /** 1件でも足したら lastAddedAt を now にする */
  addPlaylistItems(
    id: string,
    refs: readonly ItemRef[],
    before: string | null,
    now: string,
  ): Promise<PlaylistItemsEdit<PlaylistItemsAddResult>>;
  /** 外した項目を項目 ID・日時ごと戻す。lastAddedAt は変えない */
  restorePlaylistItems(
    id: string,
    removed: readonly RemovedPlaylistItem[],
  ): Promise<PlaylistItemsEdit<null>>;
  movePlaylistItems(
    id: string,
    itemIds: readonly string[],
    before: string | null,
  ): Promise<PlaylistItemsEdit<null>>;
  /** これらの作品を指す項目を1件でも持つプレイリストの数 */
  countPlaylistsContaining(workIds: readonly string[]): Promise<number>;
  /** プレイリストが無ければ null */
  removePlaylistItems(
    id: string,
    itemIds: readonly string[],
  ): Promise<PlaylistItemsRemoveResult | null>;
}

export type PlaylistUpdateResult = { row: Playlist } | { error: "pinned_hidden" };

export type PlaylistItemsEdit<T> = { ok: T } | { error: "playlist_not_found" | ItemPlacementError };
