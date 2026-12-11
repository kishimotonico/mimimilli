import { useEffect, useMemo, type RefObject } from "react";
import { useStore } from "jotai";
import { draggable } from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import type { WorkListItem } from "@mimimilli/shared";
import { useLatest } from "../../../shared/lib/useLatest";
import { MOBILE_MEDIA_QUERY, useMediaQuery } from "../../../shared/ui/useMediaQuery";
import { inListOrder, workDragData, workDragIds } from "../model/workDrag";
import { targetWorkIds } from "../../../entities/library/workSelection";
import { workSelectionAtom } from "../../../entities/library/model/workSelectionAtoms";
import {
  setWorkDragPreview,
  WORK_DRAG_PREVIEW_LIMIT,
} from "../../../entities/work/ui/WorkDragPreview";

/** 作品一覧が行・タイルへ渡す、ドラッグで運ぶ作品の決め方 */
export interface WorkDragSource {
  /** 掴んだ作品から運ぶ作品ID。一覧の表示順。選択は変えない */
  idsFor: (workId: string) => string[];
  /** プレビューに描く作品。読み込み済みの中から一覧の順に先頭の数件 */
  previewWorks: (ids: readonly string[]) => WorkListItem[];
}

function loadedCoverSrc(list: Element | null, workId: string): string | null {
  const img = list?.querySelector(`[data-work-id="${CSS.escape(workId)}"] img`);
  return img instanceof HTMLImageElement && img.complete && img.naturalWidth > 0
    ? img.currentSrc
    : null;
}

/** 作品一覧で1度呼ぶ。モバイル幅ではドラッグを出さないので null（ADR-0045） */
export function useWorkDragSource(works: readonly WorkListItem[]): WorkDragSource | null {
  const isMobile = useMediaQuery(MOBILE_MEDIA_QUERY);
  const store = useStore();
  const worksRef = useLatest(works);
  return useMemo(() => {
    if (isMobile) return null;
    return {
      idsFor: (workId) =>
        inListOrder(targetWorkIds(store.get(workSelectionAtom).ids, workId), worksRef.current),
      previewWorks: (ids) => {
        const wanted = new Set(ids);
        const picked: WorkListItem[] = [];
        for (const work of worksRef.current) {
          if (!wanted.has(work.id)) continue;
          picked.push(work);
          if (picked.length === WORK_DRAG_PREVIEW_LIMIT) break;
        }
        return picked;
      },
    };
  }, [isMobile, store, worksRef]);
}

/** 行・タイルをドラッグ元にする。仮想化で外れたら effect の後始末で登録も外れる */
export function useWorkDraggable(
  ref: RefObject<HTMLElement | null>,
  workId: string,
  source: WorkDragSource | null,
): void {
  useEffect(() => {
    const element = ref.current;
    if (!element || !source) return;
    return draggable({
      element,
      getInitialData: () => workDragData(source.idsFor(workId)),
      onGenerateDragPreview: ({ source: drag, nativeSetDragImage }) => {
        const ids = workDragIds(drag.data) ?? [];
        const list = element.closest("[data-work-list]");
        const covers = source
          .previewWorks(ids)
          .map((work) => ({ work, loadedSrc: loadedCoverSrc(list, work.id) }));
        setWorkDragPreview(nativeSetDragImage, covers, ids.length);
      },
    });
  }, [ref, workId, source]);
}
