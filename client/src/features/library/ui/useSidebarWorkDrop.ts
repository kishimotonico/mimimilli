import { useEffect, useState, type RefObject } from "react";
import { combine } from "@atlaskit/pragmatic-drag-and-drop/combine";
import { monitorForElements } from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import { autoScrollForElements } from "@atlaskit/pragmatic-drag-and-drop-auto-scroll/element";
import { useLatest } from "../../../shared/lib/useLatest";
import { trackDragOf } from "../../../entities/work/model/trackDrag";
import { workDragIds } from "../../../entities/work/model/workDrag";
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

/** サイドバーが見ているドラッグ。work は行へ落とせる作品、other は落とせないもの（トラック行）で、行を薄くするだけ */
export type SidebarDrag = "work" | "other";

/** 作品・トラックのドラッグを見張り、作品がサイドバーの行へ落ちたら onDrop を呼ぶ。
 *  返り値はドラッグ中の種類で、行の強調と薄くする表示に使う */
export function useSidebarWorkDrop({
  enabled,
  scrollRef,
  onDragStart,
  onDrop,
}: SidebarWorkDropOptions): SidebarDrag | null {
  const [dragging, setDragging] = useState<SidebarDrag | null>(null);
  const latest = useLatest({ onDragStart, onDrop });

  useEffect(() => {
    const scrollEl = scrollRef.current;
    if (!enabled || !scrollEl) return;
    type Source = { source: { data: Record<string | symbol, unknown> } };
    const isWorkDrag = ({ source }: Source) => workDragIds(source.data) !== null;
    const isSeen = ({ source }: Source) =>
      workDragIds(source.data) !== null || trackDragOf(source.data) !== null;
    const cleanup = combine(
      monitorForElements({
        canMonitor: isSeen,
        onDragStart: ({ source }) => {
          setDragging(workDragIds(source.data) !== null ? "work" : "other");
          latest.current.onDragStart();
        },
        onDrop: ({ source, location }) => {
          setDragging(null);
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
      setDragging(null);
    };
  }, [enabled, scrollRef, latest]);

  return dragging;
}
