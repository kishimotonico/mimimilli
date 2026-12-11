// サイドバーのプレイリストの行へ、作品・トラック行・プレイリストの項目を落として足す（ADR-0053「UI: サイドバー」）。

import { useEffect, useState } from "react";
import { monitorForElements } from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import { refDragOf, type RefDrag } from "../../../entities/playlist/model/dragRefs";
import { useLatest } from "../../../shared/lib/useLatest";

const PLAYLIST_DROP = "playlistDrop";

/** 行のドロップ先が getData で渡すもの */
export function playlistRowDropData(playlistId: string): Record<string, unknown> {
  return { [PLAYLIST_DROP]: playlistId };
}

/** 行が受けるドラッグか。自分のプレイリストから運んだ項目は受けない */
export function acceptsOnRow(drag: RefDrag, playlistId: string): boolean {
  return drag.kind !== "playlist-items" || drag.drag.playlistId !== playlistId;
}

/** ドラッグ中のものを返し、行へ落ちたら onDrop を呼ぶ */
export function usePlaylistRowDrop(
  enabled: boolean,
  onDrop: (playlistId: string, drag: RefDrag) => void,
): RefDrag | null {
  const [dragging, setDragging] = useState<RefDrag | null>(null);
  const latest = useLatest({ onDrop });

  useEffect(() => {
    if (!enabled) return;
    const cleanup = monitorForElements({
      canMonitor: ({ source }) => refDragOf(source.data) !== null,
      onDragStart: ({ source }) => setDragging(refDragOf(source.data)),
      onDrop: ({ source, location }) => {
        setDragging(null);
        const drag = refDragOf(source.data);
        const playlistId = location.current.dropTargets[0]?.data[PLAYLIST_DROP];
        if (drag && typeof playlistId === "string") latest.current.onDrop(playlistId, drag);
      },
    });
    return () => {
      cleanup();
      setDragging(null);
    };
  }, [enabled, latest]);

  return dragging;
}
