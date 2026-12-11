import { useCallback, useEffect, useState } from "react";
import { monitorForElements } from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import type { InsertAt } from "../../../entities/player/model/playbackIO";
import { usePlayWork } from "../../../entities/player/model/usePlayWork";
import { trackDragOf } from "../../../widgets/work-detail/model/trackDrag";
import { workDragIds } from "../../../widgets/work-list/model/workDrag";

/** キューへ足せるドラッグ。作品（表示順）か、作品ページのトラック1行 */
export type QueueDrag =
  | { kind: "works"; ids: readonly string[] }
  | { kind: "track"; workId: string; trackId: string };

export function queueDragOf(data: Record<string | symbol, unknown>): QueueDrag | null {
  const ids = workDragIds(data);
  if (ids) return { kind: "works", ids };
  const track = trackDragOf(data);
  return track ? { kind: "track", ...track } : null;
}

export const isQueueDrag = ({ source }: { source: { data: Record<string | symbol, unknown> } }) =>
  queueDragOf(source.data) !== null;

/** キューへ足せるドラッグの最中か */
export function useQueueDragging(): boolean {
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    const cleanup = monitorForElements({
      canMonitor: isQueueDrag,
      onDragStart: () => setDragging(true),
      onDrop: () => setDragging(false),
    });
    return () => {
      cleanup();
      setDragging(false);
    };
  }, []);
  return dragging;
}

/** 落としたものを at へ足す。再生は始めない。知らせはメニューの「キューに追加」と同じ */
export function useEnqueueDrop(): (drag: QueueDrag, at: InsertAt) => void {
  const { enqueueWorks, enqueueTrack } = usePlayWork();
  return useCallback(
    (drag, at) => {
      if (drag.kind === "works") {
        void enqueueWorks(
          drag.ids.map((id) => ({ id })),
          at,
        );
      } else void enqueueTrack(drag.workId, drag.trackId, at);
    },
    [enqueueWorks, enqueueTrack],
  );
}
