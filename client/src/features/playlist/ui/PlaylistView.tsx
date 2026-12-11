import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue, useSetAtom } from "jotai";
import { leaveMissingPlaylistAtom } from "../../../entities/navigation/model/appRouteStore";
import { playlistPageIdAtom } from "../../../entities/playlist/model/navigationActions";
import {
  playlistDetailQueryOptions,
  playlistsQueryOptions,
} from "../../../entities/playlist/queryOptions";
import CollectionStatus from "../../../shared/ui/CollectionStatus";
import { I } from "../../../shared/ui/Icon";
import { usePlaylistEditor } from "../model/usePlaylistEditor";

/** プレイリストの画面（/playlist/:id）。見出しと空の状態まで。項目の一覧・再生は後続のタスクで足す */
export default function PlaylistView() {
  const playlistId = useAtomValue(playlistPageIdAtom);
  const leaveMissingPlaylist = useSetAtom(leaveMissingPlaylistAtom);
  const editor = usePlaylistEditor();
  const listQuery = useQuery(playlistsQueryOptions);
  const playlist = listQuery.data?.find((row) => row.id === playlistId) ?? null;
  const detailQuery = useQuery({
    ...playlistDetailQueryOptions(playlist?.id ?? ""),
    enabled: playlist !== null,
  });

  // 一覧が読めたうえで無ければ、置き換えで保持しているライブラリへ戻る
  const missing = listQuery.isSuccess && playlist === null;
  useEffect(() => {
    if (playlistId !== null && missing) leaveMissingPlaylist(playlistId);
  }, [playlistId, missing, leaveMissingPlaylist]);

  if (!playlist) {
    return (
      <div className="mx-auto flex h-full max-w-[880px] flex-col px-10 py-10">
        {listQuery.isError ? (
          <CollectionStatus variant="list" kind="error" onRetry={listQuery.refetch} />
        ) : (
          <CollectionStatus variant="list" kind="loading" />
        )}
      </div>
    );
  }

  const itemCount = detailQuery.data?.items.length ?? null;

  return (
    <div className="mx-auto w-full max-w-[880px] px-10 pt-8 pb-20">
      <header className="flex flex-col gap-1.5 pb-4">
        {playlist.hidden && (
          <div className="mb-1 flex items-center gap-2">
            <span className="inline-flex h-[22px] items-center gap-[5px] rounded-full bg-paper-3 pr-[9px] pl-[7px] font-sans text-[11px] font-medium text-ink-1">
              <I.eyeOff size={12} />
              非表示
            </span>
            <button
              type="button"
              className="h-[22px] rounded-1 px-2 font-sans text-[11px] font-medium text-acc-ink hover:bg-paper-2"
              onClick={() => void editor.setHidden(playlist, false)}
            >
              表示する
            </button>
          </div>
        )}
        <div className="flex min-w-0 items-center gap-1.5">
          <h1 className="m-0 truncate text-[24px] leading-[1.3] font-semibold tracking-[0.005em]">
            {playlist.name}
          </h1>
          {playlist.pinned && <I.pin size={14} className="shrink-0 text-ink-3" />}
        </div>
        <div className="font-mono text-mono text-ink-2">{itemCount ?? 0} 項目</div>
      </header>
      {itemCount === 0 && (
        <div className="flex flex-col items-center gap-2.5 py-[72px] text-center text-ink-3">
          <I.playlist size={22} />
          <p className="m-0 text-[11px] leading-[1.6] text-ink-2">
            メニューの「プレイリストに追加」か、サイドバーへのドラッグで足せます
          </p>
        </div>
      )}
    </div>
  );
}
