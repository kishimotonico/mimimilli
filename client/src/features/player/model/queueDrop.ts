import { useCallback, useEffect, useState } from "react";
import { monitorForElements } from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import {
  dragItemRefs,
  isRefDrag,
  type RefDrag,
} from "../../../entities/playlist/model/dragRefs";
import type { InsertAt } from "../../../entities/player/model/playbackIO";
import { usePlayWork } from "../../../entities/player/model/usePlayWork";
import { useToast } from "../../../shared/ui/useToast";

/** キューへ足せるドラッグの最中か */
export function useQueueDragging(): boolean {
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    const cleanup = monitorForElements({
      canMonitor: isRefDrag,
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
  const toast = useToast();
  return useCallback(
    (drag, at) => {
      const refs = dragItemRefs(drag);
      if (refs.length === 0) {
        toast.error("再生できる項目がありません");
        return;
      }
      void enqueueRefs(refs, at);
    },
    [enqueueRefs, toast],
  );
}
