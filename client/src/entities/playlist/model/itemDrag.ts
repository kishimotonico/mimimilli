// プレイリストの項目の行をドラッグして運ぶデータ（ADR-0053）。落とす側は playlistItemDragOf で読む。
// addRefs は運ぶ項目のうち再生できるものの参照で、始めた時点で灰色を除いてある。ほかのプレイリストやキューへ落とす側は addRefs を読む。

import type { ItemRef } from "@mimimilli/shared";

const PLAYLIST_ITEM_DRAG_TYPE = "playlist-items";

export interface PlaylistItemDrag {
  playlistId: string;
  /** 運ぶ項目の ID。一覧の順 */
  itemIds: readonly string[];
  /** 足すときに使う参照。並びの順 */
  addRefs: readonly ItemRef[];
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
    addRefs: data.addRefs as readonly ItemRef[],
    grabbedId: data.grabbedId as string,
  };
}
