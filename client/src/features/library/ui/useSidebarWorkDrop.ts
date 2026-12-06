import { useEffect, useState, type RefObject } from "react";
import { combine } from "@atlaskit/pragmatic-drag-and-drop/combine";
import { monitorForElements } from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import { autoScrollForElements } from "@atlaskit/pragmatic-drag-and-drop-auto-scroll/element";
import { useLatest } from "../../../shared/lib/useLatest";
import { workDragIds } from "../../../widgets/work-list/model/workDrag";
import type { WorkDropAction } from "../model/workDrop";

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
  /** 作品が行へ落ちた */
  onDrop: (action: WorkDropAction, ids: readonly string[]) => void;
}

/** 作品のドラッグを見張り、サイドバーの行へ落ちたら onDrop を呼ぶ。
 *  返り値はドラッグ中かどうかで、行の強調と薄くする表示に使う */
export function useSidebarWorkDrop({
  enabled,
  scrollRef,
  onDragStart,
  onDrop,
}: SidebarWorkDropOptions): boolean {
  const [dragging, setDragging] = useState(false);
  const latest = useLatest({ onDragStart, onDrop });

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
          if (ids && action) latest.current.onDrop(action, ids);
        },
      }),
      autoScrollForElements({ element: scrollEl, canScroll: isWorkDrag }),
    );
    return () => {
      cleanup();
      setDragging(false);
    };
  }, [enabled, scrollRef, latest]);

  return dragging;
}
