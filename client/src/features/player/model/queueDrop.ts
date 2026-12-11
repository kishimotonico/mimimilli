import { useCallback, useEffect, useState } from "react";
import { monitorForElements } from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import { isRefDrag, type RefDrag } from "../../../entities/playlist/model/dragRefs";
import { useDragRefs } from "../../../entities/playlist/model/useDragRefs";
import type { InsertAt } from "../../../entities/player/model/playbackIO";
import { usePlayWork } from "../../../entities/player/model/usePlayWork";
import { useToast } from "../../../shared/ui/useToast";

export const isQueueDrag = isRefDrag;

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
export function useEnqueueDrop(): (drag: RefDrag, at: InsertAt) => void {
  const { enqueueRefs } = usePlayWork();
  const refsOf = useDragRefs();
  const toast = useToast();
  return useCallback(
    (drag, at) => {
      const refs = refsOf(drag);
      if (refs.length === 0) {
        toast.error("再生できる項目がありません");
        return;
      }
      void enqueueRefs(refs, at);
    },
    [enqueueRefs, refsOf, toast],
  );
}
