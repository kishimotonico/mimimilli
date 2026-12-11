import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Playlist } from "@mimimilli/shared";
import { PLAYLIST_QUERY_KEYS } from "../../../entities/playlist/queryKeys";
import { invalidateFresh } from "../../../shared/api/invalidateFresh";
import { useAtomValue, useSetAtom } from "jotai";
import { leaveMissingPlaylistAtom } from "../../../entities/navigation/model/appRouteStore";
import { playlistPageIdAtom } from "../../../entities/playlist/model/navigationActions";
import {
  playableItems,
  totalDurationSec,
  unplayableItems,
} from "../../../entities/playlist/model/playlistItems";
import {
  isPlaylistNotFound,
  playlistDetailQueryOptions,
  playlistsQueryOptions,
} from "../../../entities/playlist/queryOptions";
import { formatDuration } from "../../../shared/lib/format";
import CollectionStatus from "../../../shared/ui/CollectionStatus";
import { I } from "../../../shared/ui/Icon";
import { usePlaylistEditor } from "../model/usePlaylistEditor";
import { usePlaylistItemsEditor } from "../model/usePlaylistItemsEditor";
import { usePlaylistSelection } from "../model/usePlaylistSelection";
import { usePlaylistPlayback } from "../model/usePlaylistPlayback";
import PlaylistHeaderActions from "./PlaylistHeaderActions";
import PlaylistItemList from "./PlaylistItemList";
import PlaylistTitle from "./PlaylistTitle";

/** プレイリストの画面（/playlist/:id）。見出しと、項目の1本の縦の一覧 */
export default function PlaylistView() {
  const playlistId = useAtomValue(playlistPageIdAtom);
  const leaveMissingPlaylist = useSetAtom(leaveMissingPlaylistAtom);
  const queryClient = useQueryClient();
  const editor = usePlaylistEditor();
  const playback = usePlaylistPlayback();
  const itemsEditor = usePlaylistItemsEditor(playlistId ?? "");
  const { selection, setSelection, selectRestored } = usePlaylistSelection(playlistId);
  const onRestored = (itemIds: string[]) => {
    if (playlistId !== null) selectRestored(playlistId, itemIds);
  };
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const listQuery = useQuery(playlistsQueryOptions);
  const playlist = listQuery.data?.find((row) => row.id === playlistId) ?? null;
  const detailQuery = useQuery({
    ...playlistDetailQueryOptions(playlist?.id ?? ""),
    enabled: playlist !== null,
  });

  // 詳細が404なら別の画面で消えている。一覧から外して取り直し、下の退避へ渡す
  const detailGone = isPlaylistNotFound(detailQuery.error);
  useEffect(() => {
    if (playlistId === null || !detailGone) return;
    queryClient.setQueryData<Playlist[]>(PLAYLIST_QUERY_KEYS.list(), (prev) =>
      prev?.filter((row) => row.id !== playlistId),
    );
    void invalidateFresh(queryClient, { queryKey: PLAYLIST_QUERY_KEYS.list() });
  }, [playlistId, detailGone, queryClient]);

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

  const items = detailQuery.data?.items ?? null;
  const itemCount = items?.length ?? null;
  const duration = items ? totalDurationSec(items) : null;
  const meta =
    itemCount === null
      ? ""
      : duration === null
        ? `${itemCount} 項目`
        : `${itemCount} 項目 · ${formatDuration(duration)}`;
  const canPlay = items !== null && playableItems(items).length > 0;
  const unplayable = items ? unplayableItems(items) : [];

  const header = (
    <>
      <header className="flex flex-col gap-1.5 pt-8 pb-4">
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
        <PlaylistTitle
          name={playlist.name}
          pinned={playlist.pinned}
          renaming={renamingId === playlist.id}
          onStartRename={() => setRenamingId(playlist.id)}
          onCommit={(name) => void editor.rename(playlist, name)}
          onEndRename={() => setRenamingId(null)}
        />
        <div className="font-mono text-mono text-ink-2">{meta}</div>
        <PlaylistHeaderActions
          playlist={playlist}
          editor={editor}
          canPlay={canPlay}
          onPlay={() => items && void playback.playItems(items)}
          onShuffle={() => items && void playback.shuffleItems(items)}
          onEnqueue={(at) => items && void playback.enqueueItems(items, at)}
          onRename={() => setRenamingId(playlist.id)}
          unplayableCount={unplayable.length}
          onRemoveUnplayable={() =>
            void itemsEditor.remove(unplayable, { unplayable: true, onRestored })
          }
        />
      </header>
      <div className="h-px bg-line" />
    </>
  );

  if (items !== null && items.length > 0) {
    return (
      <PlaylistItemList
        playlistId={playlist.id}
        items={items}
        playback={playback}
        editor={itemsEditor}
        selection={selection}
        setSelection={setSelection}
        onRestored={onRestored}
        header={header}
      />
    );
  }

  return (
    <div className="h-full min-h-0 w-full overflow-y-auto">
      <div className="mx-auto w-full max-w-[880px] px-10">
        {header}
        {items !== null && items.length === 0 && (
          <div className="flex flex-col items-center gap-2.5 py-[72px] text-center text-ink-3">
            <I.playlist size={22} />
            <p className="m-0 text-[11px] leading-[1.6] text-ink-2">
              メニューの「プレイリストに追加」か、サイドバーへのドラッグで足せます
            </p>
          </div>
        )}
        {detailQuery.isError && (
          <div className="pt-4">
            <CollectionStatus variant="list" kind="error" onRetry={detailQuery.refetch} />
          </div>
        )}
      </div>
    </div>
  );
}
