import { deletePlaylist, getPlaylist, removePlaylistItems } from "../api";

/**
 * 作って足したプレイリストの取り消し。作った時点の項目のほかに項目が無ければ消し、
 * 別の画面で足された項目があれば、作った時点の項目だけを外してプレイリストは残す
 */
export async function undoCreatedPlaylist(
  playlistId: string,
  createdItemIds: readonly string[],
): Promise<void> {
  const created = new Set(createdItemIds);
  const { items } = await getPlaylist(playlistId);
  if (items.every((item) => created.has(item.id))) {
    await deletePlaylist(playlistId);
    return;
  }
  const remaining = items.filter((item) => created.has(item.id)).map((item) => item.id);
  if (remaining.length > 0) await removePlaylistItems(playlistId, remaining);
}
