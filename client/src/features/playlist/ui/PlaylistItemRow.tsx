import { useEffect, useRef } from "react";
import { draggable } from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import type {
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  ReactNode,
} from "react";
import type { PlaylistItemView } from "@mimimilli/shared";
import { itemReason, UNKNOWN_WORK_TITLE } from "../../../entities/playlist/model/playlistItems";
import CoverImg from "../../../entities/work/ui/CoverImg";
import { selectFixedCoverThumbnailWidth } from "../../../entities/work/ui/coverThumbnailWidth";
import { cn } from "../../../shared/lib/cn";
import { formatDuration } from "../../../shared/lib/format";
import { I } from "../../../shared/ui/Icon";
import { isFromPortaledLayer } from "../../../shared/ui/layer/layerEvents";
import {
  MenuPopup,
  MotionMenuRoot,
  MotionMenuTrigger,
  useMotionMenu,
} from "../../../shared/ui/menu/MotionMenu";
import WithTooltip from "../../../shared/ui/tooltip/WithTooltip";

export interface SelectModifiers {
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
}

/** 行をドラッグ元にするための、一覧が渡す決め方 */
export interface PlaylistRowDrag {
  data: (itemId: string) => Record<string, unknown>;
  setPreview: (
    itemId: string,
    nativeSetDragImage: ((image: Element, x: number, y: number) => void) | null,
  ) => void;
}

interface PlaylistItemRowProps {
  drag: PlaylistRowDrag;
  /** 運ばれている最中の行 */
  dragging: boolean;
  item: PlaylistItemView;
  /** 一覧の中の位置（0 から）。番号は 1 から */
  index: number;
  tabIndex: 0 | -1;
  selected: boolean;
  /** 2件以上の選択の、範囲の先端 */
  cursor: boolean;
  now: boolean;
  /** 鳴っている印のアニメーションを動かす */
  playing: boolean;
  menuOpen: boolean;
  onSelect: (id: string, modifiers: SelectModifiers) => void;
  onPlay: (item: PlaylistItemView) => void;
  onFocusItem: (id: string) => void;
  onKeyDown: (event: ReactKeyboardEvent<HTMLElement>, index: number) => void;
  /** … のメニューの中身 */
  menuItems: ReactNode;
}

const pad2 = (value: number) => String(value).padStart(2, "0");
const MORE_TEXT = "その他の操作";

function Cover({ item }: { item: PlaylistItemView }) {
  const size = item.ref.kind === "work" ? 32 : 24;
  const className = cn(item.ref.kind === "work" ? "is-work" : "is-track");
  if (item.work === null) return <span className={cn(className, "is-none")} />;
  return (
    <span className={className}>
      <CoverImg
        id={item.ref.workId}
        title={item.work.title}
        cover={item.work.coverVersion === null ? null : { version: item.work.coverVersion }}
        size={size}
        radius={item.ref.kind === "work" ? 4 : 3}
        requestWidth={selectFixedCoverThumbnailWidth(size, window.devicePixelRatio)}
        loading="lazy"
      />
    </span>
  );
}

function rowText(item: PlaylistItemView): { title: string; sub: ReactNode; duration: string } {
  const reason = itemReason(item);
  const duration =
    item.state === "ok" && item.durationSec !== null
      ? (formatDuration(item.durationSec) ?? "")
      : "";
  if (item.work === null)
    return { title: UNKNOWN_WORK_TITLE, sub: <span>{reason}</span>, duration };
  if (item.ref.kind === "work") {
    return {
      title: item.work.title,
      sub: reason ? (
        <span>{reason}</span>
      ) : (
        <span className="mono">{item.trackCount ?? 0} トラック</span>
      ),
      duration,
    };
  }
  if (item.track === null || reason) {
    return { title: item.work.title, sub: <span>{reason}</span>, duration };
  }
  return {
    title: item.track.title,
    sub: (
      <>
        <span className="mono">{pad2(item.track.number)}</span>
        <span className="wn">{item.work.title}</span>
      </>
    ),
    duration,
  };
}

/** プレイリストの項目の行。押すと選択、ダブルクリック・Enter・番号の位置の ▶ でそこから再生する */
export default function PlaylistItemRow({
  drag,
  dragging,
  item,
  index,
  tabIndex,
  selected,
  cursor,
  now,
  playing,
  menuOpen,
  onSelect,
  onPlay,
  onFocusItem,
  onKeyDown,
  menuItems,
}: PlaylistItemRowProps) {
  const off = item.state !== "ok";
  const { title, sub, duration } = rowText(item);
  const menu = useMotionMenu({ positioning: { placement: "bottom-end" } });
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    return draggable({
      element,
      getInitialData: () => drag.data(item.id),
      onGenerateDragPreview: ({ nativeSetDragImage }) =>
        drag.setPreview(item.id, nativeSetDragImage),
    });
  }, [drag, item.id]);

  const onClick = (event: ReactMouseEvent<HTMLElement>) => {
    if (isFromPortaledLayer(event)) return;
    if ((event.target as Element).closest("button")) return;
    onSelect(item.id, event);
  };

  return (
    <div
      ref={ref}
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- 中に ▶ と … のボタンを持つので button にできない
      role="row"
      tabIndex={tabIndex}
      aria-selected={selected}
      aria-label={title}
      aria-current={now ? "true" : undefined}
      data-item-id={item.id}
      data-index={index}
      data-now={now ? "" : undefined}
      className={cn(
        "mll-plrow",
        selected && "is-on",
        selected && cursor && "is-focused",
        now && "is-now",
        off && "is-off",
        dragging && "is-dragging",
        (menuOpen || menu.open) && "is-menu-open",
      )}
      onFocus={(event) => {
        if (event.target === event.currentTarget) onFocusItem(item.id);
      }}
      onKeyDown={(event) => onKeyDown(event, index)}
      onClick={onClick}
      onDoubleClick={(event) => {
        if (isFromPortaledLayer(event) || (event.target as Element).closest("button")) return;
        if (!off) onPlay(item);
      }}
    >
      <span className="mll-plrow__n">
        <span className="mll-plrow__n-mark">
          {now ? (
            <span className={cn("mll-pleq", playing && "is-playing")} aria-hidden>
              <i />
              <i />
              <i />
            </span>
          ) : (
            index + 1
          )}
        </span>
        {!off && (
          <button
            type="button"
            tabIndex={-1}
            className="mll-plrow__play"
            aria-label={`${title}から再生`}
            onClick={() => onPlay(item)}
          >
            <I.play size={13} />
          </button>
        )}
      </span>
      <span className="mll-plrow__cv">
        <Cover item={item} />
      </span>
      <span className="mll-plrow__body">
        <span className="mll-plrow__title" title={title}>
          {title}
        </span>
        <span className="mll-plrow__sub">{sub}</span>
      </span>
      <span className="mll-plrow__dur">{duration}</span>
      <MotionMenuRoot handle={menu}>
        <MotionMenuTrigger>
          <WithTooltip content={MORE_TEXT}>
            <button type="button" tabIndex={-1} aria-label={MORE_TEXT} className="mll-plrow__more">
              <I.more size={15} />
            </button>
          </WithTooltip>
        </MotionMenuTrigger>
        <MenuPopup aria-label={MORE_TEXT}>{menuItems}</MenuPopup>
      </MotionMenuRoot>
    </div>
  );
}
