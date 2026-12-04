import { useEffect, useRef, useState, type RefObject } from "react";
import { combine } from "@atlaskit/pragmatic-drag-and-drop/combine";
import { monitorForElements } from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import { autoScrollForElements } from "@atlaskit/pragmatic-drag-and-drop-auto-scroll/element";
import { workDragIds, type WorkDropAction } from "../model/workDrag";
import { useWorkBulkAssign } from "../model/useWorkBulkAssign";

/** 行のドロップ先が getData で渡すもの */
export function workDropTargetData(action: WorkDropAction): Record<string, unknown> {
  return { workDrop: action };
}

function workDropOf(data: Record<string | symbol, unknown>): WorkDropAction | null {
  return (data.workDrop as WorkDropAction | undefined) ?? null;
}

interface SidebarWorkDropOptions {
  enabled: boolean;
  scrollRef: RefObject<HTMLElement | null>;
  onDragStart: () => void;
}

/** 作品のドラッグを見張り、サイドバーの行へ落ちたらお気に入りにする／タグを付ける。
 *  返り値はドラッグ中かどうかで、行の強調と薄くする表示に使う */
export function useSidebarWorkDrop({
  enabled,
  scrollRef,
  onDragStart,
}: SidebarWorkDropOptions): boolean {
  const [dragging, setDragging] = useState(false);
  const assign = useWorkBulkAssign();
  const latest = useRef({ assign, onDragStart });
  latest.current = { assign, onDragStart };

  useEffect(() => {
    const scrollEl = scrollRef.current;
    if (!enabled || !scrollEl) return;
    const isWorkDrag = ({ source }: { source: { data: Record<string | symbol, unknown> } }) =>
      workDragIds(source.data) !== null;
    const cleanup = combine(
      monitorForElements({
        canMonitor: isWorkDrag,
        onDragStart: () => {
          setDragging(true);
          latest.current.onDragStart();
        },
        onDrop: ({ source, location }) => {
          setDragging(false);
          const ids = workDragIds(source.data);
          const target = location.current.dropTargets[0];
          const action = target ? workDropOf(target.data) : null;
          if (ids && action) latest.current.assign(action, ids);
        },
      }),
      autoScrollForElements({ element: scrollEl, canScroll: isWorkDrag }),
    );
    return () => {
      cleanup();
      setDragging(false);
    };
  }, [enabled, scrollRef]);

  return dragging;
}
