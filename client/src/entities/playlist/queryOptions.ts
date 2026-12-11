import { queryOptions } from "@tanstack/react-query";
import { ApiRequestError } from "../../shared/api/http";
import { getPlaylist, listPlaylists } from "./api";
import { PLAYLIST_QUERY_KEYS } from "./queryKeys";

/** プレイリストの一覧（position の昇順、非表示も含む）。サイドバー・パレットの前提 */
export const playlistsQueryOptions = queryOptions({
  queryKey: PLAYLIST_QUERY_KEYS.list(),
  queryFn: ({ signal }) => listPlaylists({ signal }),
});

export const isPlaylistNotFound = (error: unknown): boolean =>
  error instanceof ApiRequestError && error.status === 404;

export const playlistDetailQueryOptions = (id: string) =>
  queryOptions({
    queryKey: PLAYLIST_QUERY_KEYS.detail(id),
    queryFn: ({ signal }) => getPlaylist(id, { signal }),
    // 404 は消えた確定の応答。待たずに一覧から外して退避へ渡す
    retry: (failureCount, error) => !isPlaylistNotFound(error) && failureCount < 3,
  });
