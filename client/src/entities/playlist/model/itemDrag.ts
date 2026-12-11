// プレイリストの項目の行をドラッグして運ぶデータ（ADR-0053）。落とす側は playlistItemDragOf で読む。
// refs は項目の並びの順で、itemIds と同じ長さ。ほかのプレイリストやキューへ落とす側は refs を読む。

import type { ItemRef } from "@mimimilli/shared";

const PLAYLIST_ITEM_DRAG_TYPE = "playlist-items";

export interface PlaylistItemDrag {
  playlistId: string;
  /** 運ぶ項目の ID。一覧の順 */
  itemIds: readonly string[];
  refs: readonly ItemRef[];
  /** 掴んだ行の項目 ID */
  grabbedId: string;
}

export function playlistItemDragData(drag: PlaylistItemDrag) {
  return { type: PLAYLIST_ITEM_DRAG_TYPE, ...drag };
}

export function playlistItemDragOf(
  data: Record<string | symbol, unknown>,
): PlaylistItemDrag | null {
  if (data.type !== PLAYLIST_ITEM_DRAG_TYPE) return null;
  return {
    playlistId: data.playlistId as string,
    itemIds: data.itemIds as readonly string[],
    refs: data.refs as readonly ItemRef[],
    grabbedId: data.grabbedId as string,
  };
}
