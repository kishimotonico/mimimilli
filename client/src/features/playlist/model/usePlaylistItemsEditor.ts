// プレイリストの項目の変更の口（外す・動かす・外したものを戻す）。
// 画面へ先に反映し、送信はプレイリストごとに操作の順へ直列化し、送信中の編集がすべて終わったら取り直す。外したときだけ「元に戻す」を出す。

import { useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { PlaylistContents, PlaylistItemView } from "@mimimilli/shared";
import {
  movePlaylistItems,
  removePlaylistItems,
  restorePlaylistItems,
} from "../../../entities/playlist/api";
import { itemTitle, moveItems } from "../../../entities/playlist/model/playlistItems";
import { PLAYLIST_QUERY_KEYS } from "../../../entities/playlist/queryKeys";
import { invalidateFresh } from "../../../shared/api/invalidateFresh";
import { apiErrorMessage } from "../../../shared/lib/apiError";
import { useToast } from "../../../shared/ui/useToast";
import { createRefreshGate } from "./refreshGate";
import { sendInOrder } from "./sendInOrder";

export interface RemoveOptions {
  /** 「再生できない項目を外す」から外したとき */
  unplayable?: boolean;
  /** 元に戻したあと、戻った項目の ID（並びの順）を受ける */
  onRestored?: (itemIds: string[]) => void;
}

export interface PlaylistItemsEditor {
  remove: (items: readonly PlaylistItemView[], options?: RemoveOptions) => Promise<void>;
  /** ids を、今の並びの順を保ったまま before の前（null は末尾）へ動かす */
  move: (ids: readonly string[], before: string | null) => Promise<void>;
}

function removalMessage(
  items: readonly PlaylistItemView[],
  unplayable: boolean | undefined,
): string {
  if (unplayable) return `再生できない ${items.length} 件を外しました`;
  const [only] = items;
  return items.length === 1 && only
    ? `「${itemTitle(only)}」を外しました`
    : `${items.length} 件を外しました`;
}

export function usePlaylistItemsEditor(playlistId: string): PlaylistItemsEditor {
  const queryClient = useQueryClient();
  const toast = useToast();

  return useMemo<PlaylistItemsEditor>(() => {
    const key = PLAYLIST_QUERY_KEYS.detail(playlistId);
    const gate = createRefreshGate(() => invalidateFresh(queryClient, { queryKey: key }));
    const edit = async (change: (items: PlaylistItemView[]) => PlaylistItemView[]) => {
      // 取得中なら取り消す。取得前の値へは戻さず、楽観の変更の土台を今の値のままにする
      await queryClient.cancelQueries({ queryKey: key, exact: true }, { revert: false });
      queryClient.setQueryData<PlaylistContents>(key, (prev) =>
        prev === undefined ? prev : { ...prev, items: change(prev.items) },
      );
    };

    return {
      remove: async (items, options = {}) => {
        if (items.length === 0) return;
        const ids = new Set(items.map((item) => item.id));
        await gate.run(async () => {
          const editing = edit((current) => current.filter((item) => !ids.has(item.id)));
          let removed;
          try {
            ({ removed } = await sendInOrder(playlistId, async () => {
              await editing;
              return removePlaylistItems(playlistId, [...ids]);
            }));
          } catch (error) {
            toast.error(apiErrorMessage(error, "プレイリストから外せませんでした"));
            return;
          }
          if (removed.length === 0) return;
          let undone = false;
          toast.show({
            message: removalMessage(items, options.unplayable),
            variant: "success",
            actionLabel: "元に戻す",
            onAction: () => {
              if (undone) return;
              undone = true;
              void (async () => {
                const restored = await gate.run(async () => {
                  try {
                    await sendInOrder(playlistId, () =>
                      restorePlaylistItems(playlistId, { removed }),
                    );
                    return true;
                  } catch (error) {
                    toast.error(apiErrorMessage(error, "元に戻せませんでした"));
                    return false;
                  }
                });
                if (restored) options.onRestored?.(removed.map((item) => item.id));
              })();
            },
            dismissOnUnmount: false,
          });
        });
      },
      move: async (ids, before) => {
        const moving = new Set(ids);
        await gate.run(async () => {
          const editing = edit((current) => moveItems(current, moving, before));
          try {
            await sendInOrder(playlistId, async () => {
              await editing;
              return movePlaylistItems(playlistId, { itemIds: [...ids], before });
            });
          } catch (error) {
            toast.error(apiErrorMessage(error, "並べ替えを保存できませんでした"));
          }
        });
      },
    };
  }, [queryClient, toast, playlistId]);
}
