import { useEffect, type RefObject } from "react";
import type { WorkListItem } from "@mimimilli/shared";
import { draggable } from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import { combine } from "@atlaskit/pragmatic-drag-and-drop/combine";
import { MOBILE_MEDIA_QUERY, useMediaQuery } from "../../../shared/ui/useMediaQuery";
import { setWorkDragPreview } from "../../../entities/work/ui/WorkDragPreview";
import { trackDragData } from "../../../entities/work/model/trackDrag";

type DragWork = Pick<WorkListItem, "id" | "title" | "cover">;

/** 画面に読み込み済みのカバー画像。ブラウザはドラッグの開始時に描くので、読み込み済みのものを使い回す */
function loadedCoverSrc(workId: string): string | null {
  const marker = `/media/cover/${encodeURIComponent(workId)}?`;
  const img = [...document.images].find(
    (candidate) =>
      candidate.src.includes(marker) && candidate.complete && candidate.naturalWidth > 0,
  );
  return img?.currentSrc ?? null;
}

/** 作品ページのトラック行（[data-track-id]）を、1行ずつドラッグ元にする。モバイル幅では出さない */
export function useTrackDrag(
  containerRef: RefObject<HTMLElement | null>,
  work: DragWork,
  enabled: boolean,
  tracks: readonly { id: string }[],
): void {
  const isMobile = useMediaQuery(MOBILE_MEDIA_QUERY);
  useEffect(() => {
    const container = containerRef.current;
    if (!container || !enabled || isMobile) return;
    const rows = container.querySelectorAll<HTMLElement>("[data-track-id]");
    return combine(
      ...[...rows].map((element) =>
        draggable({
          element,
          getInitialData: () =>
            trackDragData({ workId: work.id, trackId: element.dataset.trackId! }),
          onGenerateDragPreview: ({ nativeSetDragImage }) => {
            setWorkDragPreview(
              nativeSetDragImage,
              [{ work, loadedSrc: loadedCoverSrc(work.id) }],
              1,
            );
          },
        }),
      ),
    );
  }, [containerRef, enabled, isMobile, work, tracks]);
}
