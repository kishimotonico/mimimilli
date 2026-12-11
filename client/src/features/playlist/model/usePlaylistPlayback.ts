// プレイリストの項目からキューへ入れる口（ADR-0053「再生とキューとの関係」）。
// 灰色の項目は列を作る時点で除き、入れ方は QueueRequest の1本に渡す。

import { useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { PlaylistItemView } from "@mimimilli/shared";
import { startAt } from "../../../entities/player/model/queueRequest";
import { useEnqueueRequest } from "../../../entities/player/model/useEnqueueRequest";
import { playlistDetailQueryOptions } from "../../../entities/playlist/queryOptions";
import {
  playableItems,
  shuffled,
  toQueueItems,
} from "../../../entities/playlist/model/playlistItems";
import { useToast } from "../../../shared/ui/useToast";

export type EnqueueAt = "next" | "end";

const NOTHING_PLAYABLE = "再生できる項目がありません";

export interface PlaylistPlayback {
  /** items の再生できる項目でキューを置き換え、fromItemId の項目から（無ければ先頭から）鳴らす */
  playItems: (items: readonly PlaylistItemView[], fromItemId?: string) => Promise<void>;
  /** 再生できる項目を項目の単位で混ぜ、キューを置き換えて先頭から鳴らす */
  shuffleItems: (items: readonly PlaylistItemView[], random?: () => number) => Promise<void>;
  enqueueItems: (items: readonly PlaylistItemView[], at: EnqueueAt) => Promise<void>;
  /** 項目を取り直してから再生・追加する（サイドバーの右クリック用） */
  playPlaylist: (playlistId: string) => Promise<void>;
  enqueuePlaylist: (playlistId: string, at: EnqueueAt) => Promise<void>;
}

export function usePlaylistPlayback(): PlaylistPlayback {
  const enqueue = useEnqueueRequest();
  const queryClient = useQueryClient();
  const toast = useToast();

  return useMemo<PlaylistPlayback>(() => {
    const playItems: PlaylistPlayback["playItems"] = async (items, fromItemId) => {
      const playable = playableItems(items);
      if (playable.length === 0) {
        toast.error(NOTHING_PLAYABLE);
        return;
      }
      const index = Math.max(
        0,
        playable.findIndex((item) => item.id === fromItemId),
      );
      await enqueue({
        items: toQueueItems(playable),
        place: { kind: "replace", start: startAt(index) },
      });
    };
    const shuffleItems: PlaylistPlayback["shuffleItems"] = (items, random = Math.random) =>
      playItems(shuffled(playableItems(items), random));
    const enqueueItems: PlaylistPlayback["enqueueItems"] = async (items, at) => {
      const playable = playableItems(items);
      if (playable.length === 0) {
        toast.error(NOTHING_PLAYABLE);
        return;
      }
      await enqueue({ items: toQueueItems(playable), place: { kind: "insert", at } });
    };
    const fetchItems = async (playlistId: string) => {
      try {
        const contents = await queryClient.fetchQuery({
          ...playlistDetailQueryOptions(playlistId),
          staleTime: 0,
        });
        return contents.items;
      } catch {
        toast.error("プレイリストを読み込めませんでした");
        return null;
      }
    };
    return {
      playItems,
      shuffleItems,
      enqueueItems,
      playPlaylist: async (playlistId) => {
        const items = await fetchItems(playlistId);
        if (items) await playItems(items);
      },
      enqueuePlaylist: async (playlistId, at) => {
        const items = await fetchItems(playlistId);
        if (items) await enqueueItems(items, at);
      },
    };
  }, [enqueue, queryClient, toast]);
}
