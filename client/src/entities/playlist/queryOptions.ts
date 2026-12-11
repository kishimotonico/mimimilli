import { queryOptions } from "@tanstack/react-query";
import { getPlaylist, listPlaylists } from "./api";
import { PLAYLIST_QUERY_KEYS } from "./queryKeys";

/** プレイリストの一覧（position の昇順、非表示も含む）。サイドバー・パレットの前提 */
export const playlistsQueryOptions = queryOptions({
  queryKey: PLAYLIST_QUERY_KEYS.list(),
  queryFn: ({ signal }) => listPlaylists({ signal }),
});

export const playlistDetailQueryOptions = (id: string) =>
  queryOptions({
    queryKey: PLAYLIST_QUERY_KEYS.detail(id),
    queryFn: ({ signal }) => getPlaylist(id, { signal }),
  });
