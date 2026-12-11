import { useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { PlaylistContaining } from "@mimimilli/shared";
import { countPlaylistsContaining } from "../api";
import { PLAYLIST_QUERY_KEYS } from "../queryKeys";

/**
 * 登録解除の確認を開く前に、対象の作品がプレイリストに入っているかを引く。
 * 確認は引き終わってから開くので、文面は最初から確定している。引けなかったときは false（登録解除そのものは止めない）
 */
export function useFetchInPlaylists(): (target: PlaylistContaining) => Promise<boolean> {
  const queryClient = useQueryClient();
  return useCallback(
    async (target) => {
      try {
        const count = await queryClient.fetchQuery({
          queryKey: [...PLAYLIST_QUERY_KEYS.all(), "containing", target] as const,
          queryFn: ({ signal }) => countPlaylistsContaining(target, { signal }),
          staleTime: 0,
          gcTime: 0,
        });
        return count > 0;
      } catch {
        return false;
      }
    },
    [queryClient],
  );
}
