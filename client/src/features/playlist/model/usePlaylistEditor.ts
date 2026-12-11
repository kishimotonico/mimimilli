// プレイリストの一覧の変更の口（作成・名前・ピン留め・非表示・削除と取り消し・並べ替え）。
// 成功応答をキャッシュへ ID 単位で反映し、失敗はトーストで見せて一覧を取り直す。

import { useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import type { Playlist, PlaylistDetail, PlaylistPatch, PlaylistSnapshot } from "@mimimilli/shared";
import {
  createPlaylist,
  deletePlaylist,
  reorderPlaylists,
  restorePlaylist,
  updatePlaylist,
} from "../../../entities/playlist/api";
import { openPlaylistAtom } from "../../../entities/playlist/model/navigationActions";
import { PLAYLIST_QUERY_KEYS } from "../../../entities/playlist/queryKeys";
import { invalidateFresh } from "../../../shared/api/invalidateFresh";
import { ApiRequestError } from "../../../shared/api/http";
import { apiErrorMessage } from "../../../shared/lib/apiError";
import { REORDER_STALE_MESSAGE } from "../../../shared/ui/sidebar/model/reorder";
import { useToast } from "../../../shared/ui/useToast";

export interface PlaylistEditor {
  /** 作って開く。失敗は null */
  create: (name: string) => Promise<Playlist | null>;
  rename: (playlist: Playlist, name: string) => Promise<boolean>;
  setPinned: (playlist: Playlist, pinned: boolean) => Promise<boolean>;
  /** 非表示にするとピン留めも外れる。トーストは出さない */
  setHidden: (playlist: Playlist, hidden: boolean) => Promise<boolean>;
  /** 消して「元に戻す」を出す。開いている画面からの退避は route の補正が行う */
  remove: (playlist: Playlist) => Promise<void>;
  /** 非表示も含む全件の ID を新しい順に。先に画面へ反映し、失敗したら取り直す */
  reorder: (ids: string[]) => Promise<void>;
}

const rowOf = (detail: PlaylistDetail | Playlist): Playlist => ({
  id: detail.id,
  name: detail.name,
  position: detail.position,
  pinned: detail.pinned,
  hidden: detail.hidden,
  createdAt: detail.createdAt,
  lastAddedAt: detail.lastAddedAt,
});

export function usePlaylistEditor(): PlaylistEditor {
  const queryClient = useQueryClient();
  const toast = useToast();
  const openPlaylist = useSetAtom(openPlaylistAtom);

  return useMemo<PlaylistEditor>(() => {
    const key = PLAYLIST_QUERY_KEYS.list();
    const refresh = () => invalidateFresh(queryClient, { queryKey: key });

    const upsert = (row: Playlist) =>
      queryClient.setQueryData<Playlist[]>(key, (prev) => {
        if (prev === undefined) return prev;
        const next = prev.some((candidate) => candidate.id === row.id)
          ? prev.map((candidate) => (candidate.id === row.id ? row : candidate))
          : [...prev, row];
        return next.sort((a, b) => a.position - b.position);
      });

    const attempt = async <T>(
      failure: string,
      request: () => Promise<T>,
      staleMessage?: string,
    ): Promise<T | null> => {
      try {
        return await request();
      } catch (error) {
        const stale =
          staleMessage !== undefined && error instanceof ApiRequestError && error.status === 400;
        toast.error(stale ? staleMessage : apiErrorMessage(error, failure));
        await refresh();
        return null;
      }
    };

    const patch = async (playlist: Playlist, change: PlaylistPatch, failure: string) => {
      const row = await attempt(failure, () => updatePlaylist(playlist.id, change));
      if (row === null) return false;
      upsert(row);
      return true;
    };

    const restore = async (snapshot: PlaylistSnapshot) => {
      const detail = await attempt("元に戻せませんでした", () => restorePlaylist(snapshot));
      if (detail === null) return;
      await refresh();
    };

    return {
      create: async (name) => {
        const result = await attempt(`「${name}」を作れませんでした`, () =>
          createPlaylist({ name }),
        );
        if (result === null) return null;
        const row = rowOf(result.playlist);
        upsert(row);
        openPlaylist(row.id);
        return row;
      },
      rename: (playlist, name) =>
        patch(playlist, { name }, `「${playlist.name}」の名前を変更できませんでした`),
      setPinned: (playlist, pinned) =>
        patch(playlist, { pinned }, `「${playlist.name}」を保存できませんでした`),
      setHidden: (playlist, hidden) =>
        patch(playlist, { hidden }, `「${playlist.name}」を保存できませんでした`),
      remove: async (playlist) => {
        const snapshot = await attempt(`「${playlist.name}」を削除できませんでした`, () =>
          deletePlaylist(playlist.id),
        );
        if (snapshot === null) return;
        queryClient.setQueryData<Playlist[]>(key, (prev) =>
          prev?.filter((candidate) => candidate.id !== playlist.id),
        );
        let undone = false;
        toast.show({
          message: `「${snapshot.name}」を削除しました`,
          variant: "success",
          actionLabel: "元に戻す",
          onAction: () => {
            if (undone) return;
            undone = true;
            void restore(snapshot);
          },
          dismissOnUnmount: false,
        });
      },
      reorder: async (ids) => {
        await queryClient.cancelQueries({ queryKey: key, exact: true });
        const before = queryClient.getQueryData<Playlist[]>(key);
        if (before) {
          const byId = new Map(before.map((row) => [row.id, row]));
          queryClient.setQueryData(
            key,
            ids.flatMap((id, position) => {
              const row = byId.get(id);
              return row ? [{ ...row, position }] : [];
            }),
          );
        }
        const rows = await attempt(
          "並び順を保存できませんでした",
          () => reorderPlaylists(ids),
          REORDER_STALE_MESSAGE,
        );
        if (rows !== null) queryClient.setQueryData(key, rows);
      },
    };
  }, [queryClient, toast, openPlaylist]);
}
