import type { ComponentProps } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import type { WorkListItem } from "@mimimilli/shared";
import { pointerOutsideOfPreview } from "@atlaskit/pragmatic-drag-and-drop/element/pointer-outside-of-preview";
import { setCustomNativeDragPreview } from "@atlaskit/pragmatic-drag-and-drop/element/set-custom-native-drag-preview";
import CoverImg from "./CoverImg";
import { selectFixedCoverThumbnailWidth } from "./coverThumbnailWidth";

export const WORK_DRAG_PREVIEW_LIMIT = 3;

const TILTS = [-5, 0, 5];

export interface WorkDragPreviewCover {
  work: Pick<WorkListItem, "id" | "title"> & { cover: ComponentProps<typeof CoverImg>["cover"] };
  /** 一覧に読み込み済みの画像。ブラウザはドラッグの開始時に描くので、読み込み済みのものを使い回す */
  loadedSrc: string | null;
}

/** ドラッグ中のプレビュー。先頭3件までのカバーをずらして重ね、2件以上なら件数を添える */
export default function WorkDragPreview({
  covers,
  count,
}: {
  covers: readonly WorkDragPreviewCover[];
  count: number;
}) {
  const tilted = covers.length > 1;
  const requestWidth = selectFixedCoverThumbnailWidth(44, window.devicePixelRatio);
  return (
    <div className="mll-work-drag-preview">
      {covers
        .map(({ work, loadedSrc }, index) => (
          <span
            key={work.id}
            className="mll-work-drag-preview__cover"
            style={{
              left: 4 + index * 8,
              top: 4 + index * 6,
              transform: tilted ? `rotate(${TILTS[index]}deg)` : undefined,
            }}
          >
            {loadedSrc ? (
              <img src={loadedSrc} alt="" />
            ) : (
              <CoverImg
                id={work.id}
                title={work.title}
                cover={work.cover}
                size={44}
                radius={4}
                requestWidth={requestWidth}
              />
            )}
          </span>
        ))
        .reverse()}
      {count >= 2 && <span className="mll-work-drag-preview__badge">{count}件</span>}
    </div>
  );
}

/** onGenerateDragPreview から呼び、ポインターの右下に WorkDragPreview を出す */
export function setWorkDragPreview(
  nativeSetDragImage: ((image: Element, x: number, y: number) => void) | null,
  covers: readonly WorkDragPreviewCover[],
  count: number,
) {
  setCustomNativeDragPreview({
    nativeSetDragImage,
    getOffset: pointerOutsideOfPreview({ x: "12px", y: "8px" }),
    render: ({ container }) => {
      const root = createRoot(container);
      flushSync(() => {
        root.render(<WorkDragPreview covers={covers} count={count} />);
      });
      return () => root.unmount();
    },
  });
}
