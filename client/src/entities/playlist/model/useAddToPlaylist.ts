// 作品・トラックをプレイリストの末尾へ足す口。結果は「元に戻す」つきのトーストで知らせる（ADR-0053「UI: 足す入口」）。
// トーストは発行元ごとに前のものを置き換えるので、メニューを持つ widget で1回だけ呼ぶ（usePlaylistAddFlow）。

import { useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { ItemRef, Playlist } from "@mimimilli/shared";
import { invalidateFresh } from "../../../shared/api/invalidateFresh";
import { apiErrorMessage } from "../../../shared/lib/apiError";
import { useToast } from "../../../shared/ui/useToast";
import { addPlaylistItems, createPlaylist, deletePlaylist, removePlaylistItems } from "../api";
import { PLAYLIST_QUERY_KEYS } from "../queryKeys";

export interface AddToPlaylist {
  /** 足す。失敗はトーストで知らせる */
  add: (playlist: Pick<Playlist, "id" | "name">, refs: readonly ItemRef[]) => Promise<void>;
  /** 作って足す。画面は移らない。失敗は false */
  createAndAdd: (
    name: string,
    refs: readonly ItemRef[],
    /** 呼び出し側で項目にできなかった数。知らせの「追加できませんでした」に足す */
    notAdded?: number,
  ) => Promise<boolean>;
}

export function addedMessage(name: string, count: number, skipped: number): string {
  const base = count >= 2 ? `${count}件を「${name}」に追加しました` : `「${name}」に追加しました`;
  return skipped > 0 ? `${base}（${skipped}件は追加できませんでした）` : base;
}

export function createdMessage(name: string, added: number, skipped: number): string {
  if (added === 0) return `「${name}」を作りましたが、${skipped}件は追加できませんでした`;
  return skipped > 0
    ? `「${name}」を作って追加しました（${skipped}件は追加できませんでした）`
    : `「${name}」を作って追加しました`;
}

export function useAddToPlaylist(): AddToPlaylist {
  const queryClient = useQueryClient();
  const toast = useToast();

  return useMemo<AddToPlaylist>(() => {
    const refresh = () => invalidateFresh(queryClient, { queryKey: PLAYLIST_QUERY_KEYS.all() });
    const invalidateDetail = (id: string) =>
      queryClient.invalidateQueries({ queryKey: PLAYLIST_QUERY_KEYS.detail(id) });

    const showUndoable = (message: string, undo: () => Promise<unknown>) => {
      let undone = false;
      toast.show({
        message,
        variant: "success",
        actionLabel: "元に戻す",
        onAction: () => {
          if (undone) return;
          undone = true;
          undo().then(
            () => refresh(),
            (error: unknown) => toast.error(apiErrorMessage(error, "元に戻せませんでした")),
          );
        },
        dismissOnUnmount: false,
      });
    };

    return {
      add: async (playlist, refs) => {
        if (refs.length === 0) return;
        try {
          const { itemIds, skippedCount } = await addPlaylistItems(playlist.id, [...refs]);
          if (itemIds.length === 0) {
            toast.error(`${skippedCount}件は「${playlist.name}」に追加できませんでした`);
          } else {
            showUndoable(addedMessage(playlist.name, itemIds.length, skippedCount), async () => {
              await removePlaylistItems(playlist.id, itemIds);
              await invalidateDetail(playlist.id);
            });
          }
        } catch (error) {
          toast.error(apiErrorMessage(error, `「${playlist.name}」に追加できませんでした`));
        }
        await refresh();
        void invalidateDetail(playlist.id);
      },
      createAndAdd: async (name, refs, notAdded = 0) => {
        try {
          const { playlist, skippedCount } = await createPlaylist({ name, items: [...refs] });
          showUndoable(
            createdMessage(playlist.name, playlist.items.length, skippedCount + notAdded),
            () => deletePlaylist(playlist.id),
          );
          await refresh();
          return true;
        } catch (error) {
          toast.error(apiErrorMessage(error, `「${name}」を作れませんでした`));
          return false;
        }
      },
    };
  }, [queryClient, toast]);
}
