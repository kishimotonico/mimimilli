import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { useSetAtom } from "jotai";
import { combine } from "@atlaskit/pragmatic-drag-and-drop/combine";
import {
  draggable,
  dropTargetForElements,
  monitorForElements,
} from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import { autoScrollForElements } from "@atlaskit/pragmatic-drag-and-drop-auto-scroll/element";
import {
  attachInstruction,
  extractInstruction,
} from "@atlaskit/pragmatic-drag-and-drop-hitbox/list-item";
import { usePlaybackService } from "../../../../entities/player/model/PlaybackServiceProvider";
import { folderOf, type EntryId, type QueueEntry } from "../../../../entities/player/model/queue";
import CoverImg from "../../../../entities/work/ui/CoverImg";
import { selectFixedCoverThumbnailWidth } from "../../../../entities/work/ui/coverThumbnailWidth";
import { openWorkPageAtom } from "../../../../entities/work/model/navigationActions";
import type { CachedTitles } from "../../model/useCachedTitles";
import { cn } from "../../../../shared/lib/cn";
import { focusVirtualItem } from "../../../../shared/lib/focusVirtualItem";
import { useLatest } from "../../../../shared/lib/useLatest";
import { formatTime } from "../../../../shared/lib/format";
import { I } from "../../../../shared/ui/Icon";
import { isFromPortaledLayer } from "../../../../shared/ui/layer/layerEvents";
import WithTooltip from "../../../../shared/ui/tooltip/WithTooltip";
import { useVirtualList } from "../../../../shared/ui/useVirtualList";
import {
  currentItemIndex,
  dropBeforeId,
  type DropEdge,
  type QueueHeadingItem,
  type QueueListItem,
  type QueueRowItem,
} from "../../model/queueList";
import { UNPLAYABLE_TEXT, type QueueEntryView } from "../../model/queueEntryView";
import { refDragOf } from "../../../../entities/playlist/model/dragRefs";
import { isQueueDrag, useEnqueueDrop } from "../../model/queueDrop";
import { QueueHeadingMenu, QueueRowMenu } from "./QueueMenus";

const DRAG_TYPE = "play-queue-item";
const LIST_DROP = "queueListDrop";

/** 一覧そのものへ落とした位置。最後の項目より下は末尾、項目どうしのすき間は隣の項目の前か後ろ */
type ListDrop = { at: "end" } | { at: "item"; key: string; edge: DropEdge } | null;

function resolveListDrop(
  list: HTMLElement,
  wrapper: HTMLElement | null,
  items: readonly QueueListItem[],
  clientY: number,
): ListDrop {
  if (!wrapper) return null;
  if (clientY >= wrapper.getBoundingClientRect().bottom) return { at: "end" };
  const nodes = [...list.querySelectorAll<HTMLElement>(".mle-queue__item[data-index]")];
  const first = nodes[0];
  if (!first) return null;
  const hit =
    nodes.find((node) => {
      const rect = node.getBoundingClientRect();
      return clientY >= rect.top && clientY < rect.bottom;
    }) ?? (clientY < first.getBoundingClientRect().top ? first : null);
  const item = hit ? items[Number(hit.dataset.index)] : undefined;
  if (!hit || !item) return null;
  const rect = hit.getBoundingClientRect();
  return {
    at: "item",
    key: item.key,
    edge: clientY < rect.top + rect.height / 2 ? "before" : "after",
  };
}
const ROW_ESTIMATE = 34;

const measureItem = (element: Element) => element.getBoundingClientRect().height;
const indexSelector = (index: number) => `[data-queue-index="${index}"]`;
const pad2 = (value: number) => String(value).padStart(2, "0");

interface DragState {
  dragging: boolean;
  drop: DropEdge | null;
}

/** 行・見出しをドラッグ元とドロップ先にする。見出しは要素全体、行はつまみで掴む */
function useQueueItemDrag(
  key: string,
  elementRef: RefObject<HTMLElement | null>,
  handleRef: RefObject<HTMLElement | null> | null,
): DragState {
  const [state, setState] = useState<DragState>({ dragging: false, drop: null });
  useEffect(() => {
    const element = elementRef.current;
    if (!element) return;
    return combine(
      draggable({
        element,
        dragHandle: handleRef?.current ?? undefined,
        getInitialData: () => ({ type: DRAG_TYPE, key }),
        onDragStart: () => setState((current) => ({ ...current, dragging: true })),
        onDrop: () => setState((current) => ({ ...current, dragging: false })),
      }),
      dropTargetForElements({
        element,
        canDrop: ({ source }) =>
          isQueueDrag({ source }) || (source.data.type === DRAG_TYPE && source.data.key !== key),
        getData: ({ input, element: target }) =>
          attachInstruction(
            { type: DRAG_TYPE, key },
            {
              input,
              element: target,
              operations: { "reorder-before": "available", "reorder-after": "available" },
            },
          ),
        onDrag: ({ self }) => {
          const operation = extractInstruction(self.data)?.operation;
          const drop =
            operation === "reorder-before"
              ? "before"
              : operation === "reorder-after"
                ? "after"
                : null;
          setState((current) => (current.drop === drop ? current : { ...current, drop }));
        },
        onDragLeave: () => setState((current) => ({ ...current, drop: null })),
        onDrop: () => setState((current) => ({ ...current, drop: null })),
      }),
    );
  }, [key, elementRef, handleRef]);
  return state;
}

function dragClasses({ dragging, drop }: DragState) {
  return cn(
    dragging && "is-dragging",
    drop === "before" && "is-drop-before",
    drop === "after" && "is-drop-after",
  );
}

function Equalizer({ isPlaying }: { isPlaying: boolean }) {
  return (
    <span className={cn("barwave", !isPlaying && "is-paused")} aria-hidden>
      <span />
      <span />
      <span />
    </span>
  );
}

interface ItemCommonProps {
  index: number;
  tabIndex: number;
  isPlaying: boolean;
  onFocusItem: (key: string) => void;
  onKeyDown: (event: ReactKeyboardEvent<HTMLElement>, index: number) => void;
}

function HeadingCover({ heading, workTitle }: { heading: QueueHeadingItem; workTitle: string }) {
  const { first } = heading;
  if (first.kind === "file") {
    return (
      <span className="mle-queue__cover is-file" aria-hidden>
        <I.file size={12} />
      </span>
    );
  }
  const { coverVersion } = first.label;
  return (
    <span className="mle-queue__cover" aria-hidden>
      <CoverImg
        id={first.workId}
        title={workTitle}
        cover={coverVersion === null ? null : { version: coverVersion }}
        size={20}
        radius={3}
        loading="lazy"
        requestWidth={selectFixedCoverThumbnailWidth(20, window.devicePixelRatio)}
      />
    </span>
  );
}

interface HeadingProps extends ItemCommonProps {
  heading: QueueHeadingItem;
  /** 詳細キャッシュにある作品の題 */
  cachedWorkTitle: string | undefined;
  views: ReadonlyMap<EntryId, QueueEntryView>;
  onToggle: (key: string) => void;
  onRemove: (entryIds: readonly EntryId[]) => void;
  onOpenWorkPage: (workId: string) => void;
}

function QueueHeading({
  heading,
  cachedWorkTitle,
  views,
  index,
  tabIndex,
  isPlaying,
  onFocusItem,
  onKeyDown,
  onToggle,
  onRemove,
  onOpenWorkPage,
}: HeadingProps) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useQueueItemDrag(heading.key, ref, null);
  const { first } = heading;
  const isFolder = first.kind === "file";
  const name =
    first.kind === "file"
      ? folderOf(first.path) || "/"
      : (cachedWorkTitle ?? first.label.workTitle);
  const allOff = heading.entryIds.every((id) => views.get(id)?.unplayable);
  const nowView = heading.current ? views.get(heading.current.id) : undefined;
  const workId = heading.workId;

  return (
    <div
      ref={ref}
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- 中に … のボタンを持つので button にできない
      role="button"
      tabIndex={tabIndex}
      aria-expanded={heading.open}
      aria-label={`${name}（${heading.entryIds.length} トラック）`}
      data-queue-index={index}
      data-queue-heading=""
      className={cn(
        "mle-queue__heading",
        heading.open && "is-open",
        heading.current && "has-now",
        heading.allPlayed && "is-played",
        allOff && "is-off",
        dragClasses(drag),
      )}
      onFocus={(event) => {
        if (event.target === event.currentTarget) onFocusItem(heading.key);
      }}
      onKeyDown={(event) => onKeyDown(event, index)}
      onClick={(event) => {
        if (isFromPortaledLayer(event) || (event.target as Element).closest("button")) return;
        onToggle(heading.collapseKey);
      }}
    >
      <span className="mle-queue__tri" aria-hidden>
        <I.disclosure size={10} />
      </span>
      <HeadingCover heading={heading} workTitle={name} />
      <span className="mle-queue__heading-text">
        <b className={cn("mle-queue__heading-name", isFolder && "is-path")} title={name}>
          {name}
        </b>
        {heading.current && !heading.open && nowView && (
          <small className="mle-queue__heading-now" data-queue-heading-now="">
            <em>{nowView.number !== null ? pad2(nowView.number) : ""}</em>
            <span>{nowView.title}</span>
            <Equalizer isPlaying={isPlaying} />
          </small>
        )}
      </span>
      <span className="mle-queue__count">{heading.entryIds.length} トラック</span>
      <QueueHeadingMenu
        isFolder={isFolder}
        onRemove={() => onRemove(heading.entryIds)}
        onOpenWorkPage={workId !== null ? () => onOpenWorkPage(workId) : null}
        workPageDisabled={allOff}
      />
    </div>
  );
}

interface RowProps extends ItemCommonProps {
  row: QueueRowItem;
  view: QueueEntryView;
  isNew: boolean;
  onJump: (entryId: EntryId) => void;
  onPlayNext: (entryId: EntryId) => void;
  onRemove: (entryIds: readonly EntryId[]) => void;
  onOpenWorkPage: (workId: string) => void;
}

function QueueRow({
  row,
  view,
  index,
  tabIndex,
  isPlaying,
  isNew,
  onFocusItem,
  onKeyDown,
  onJump,
  onPlayNext,
  onRemove,
  onOpenWorkPage,
}: RowProps) {
  const ref = useRef<HTMLDivElement>(null);
  const gripRef = useRef<HTMLSpanElement>(null);
  const drag = useQueueItemDrag(row.key, ref, gripRef);
  const { entry, position } = row;
  const off = view.unplayable !== null;
  const current = position === "current";
  const number = entry.kind === "file" ? row.ordinal : view.number;
  const duration = view.durationSec !== null ? formatTime(view.durationSec) : null;
  const workId = entry.kind === "track" ? entry.workId : null;

  const element = (
    <div
      ref={ref}
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- 中に … のボタンを持つので button にできない
      role="button"
      tabIndex={tabIndex}
      aria-label={view.title}
      aria-current={current ? "true" : undefined}
      aria-disabled={off || undefined}
      data-queue-index={index}
      data-queue-row={entry.id}
      className={cn(
        "mle-queue__row",
        position === "played" && "is-played",
        current && "is-now",
        off && "is-off",
        isNew && "is-new",
        dragClasses(drag),
      )}
      onFocus={(event) => {
        if (event.target === event.currentTarget) onFocusItem(row.key);
      }}
      onKeyDown={(event) => onKeyDown(event, index)}
      onClick={(event) => {
        if (isFromPortaledLayer(event)) return;
        const target = event.target as Element;
        if (target.closest("button") || target.closest(".mle-queue__grip")) return;
        if (!off) onJump(entry.id);
      }}
    >
      <span ref={gripRef} className="mle-queue__grip" aria-hidden>
        <I.grip size={14} />
      </span>
      <span className="mle-queue__num">{number !== null ? pad2(number) : ""}</span>
      <span className="mle-queue__name" title={view.title}>
        {view.title}
      </span>
      <span className="mle-queue__tail">
        {current && <Equalizer isPlaying={isPlaying} />}
        {duration && <span className="mle-queue__duration">{duration}</span>}
        <QueueRowMenu
          canPlayNext={!current && !off}
          onPlayNext={() => onPlayNext(entry.id)}
          onRemove={() => onRemove([entry.id])}
          onOpenWorkPage={workId !== null ? () => onOpenWorkPage(workId) : null}
          workPageDisabled={view.unplayable === "notFound"}
        />
      </span>
    </div>
  );
  if (!view.unplayable) return element;
  return <WithTooltip content={UNPLAYABLE_TEXT[view.unplayable]}>{element}</WithTooltip>;
}

interface QueueListProps {
  items: readonly QueueListItem[];
  entries: readonly QueueEntry[];
  views: ReadonlyMap<EntryId, QueueEntryView>;
  titles: ReadonlyMap<string, CachedTitles>;
  isPlaying: boolean;
  newIds: ReadonlySet<EntryId>;
  /** 開いたときに現在の行へフォーカスを移す */
  focusCurrent: boolean;
  onToggleHeading: (key: string) => void;
}

/** 見出しと行の一覧。仮想化し、↑↓ で見出しと行を移り、Enter で行なら移り、見出しなら開閉する */
export default function QueueList({
  items,
  entries,
  views,
  titles,
  isPlaying,
  newIds,
  focusCurrent,
  onToggleHeading,
}: QueueListProps) {
  const playback = usePlaybackService();
  const openWorkPage = useSetAtom(openWorkPageAtom);
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const latest = useRef({ items, entries });
  latest.current = { items, entries };

  const getItemKey = useCallback((index: number) => latest.current.items[index]?.key ?? index, []);
  const { scrollRef, virtualizer, virtualItems, wrapperStyle, getItemStyle } = useVirtualList({
    count: items.length,
    estimateSize: ROW_ESTIMATE,
    measureElement: measureItem,
    getItemKey,
    overscan: 8,
  });

  // 開いたとき、現在の行を上から3分の1に寄せる。Q で開いたときはフォーカスも移す
  useLayoutEffect(() => {
    const container = scrollRef.current;
    const index = currentItemIndex(latest.current.items);
    if (!container || index < 0) return;
    const offset = virtualizer.getOffsetForIndex(index, "start")?.[0] ?? 0;
    virtualizer.scrollToOffset(Math.max(0, offset - container.clientHeight / 3));
    if (focusCurrent) focusVirtualItem(container, virtualizer, index, indexSelector(index));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 開いたときに1回だけ
  }, []);

  const enqueueDrop = useEnqueueDrop();
  const enqueueDropRef = useLatest(enqueueDrop);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [listMark, setListMark] = useState<string | null>(null);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const accepts = ({ source }: { source: { data: Record<string | symbol, unknown> } }) =>
      source.data.type === DRAG_TYPE || isQueueDrag({ source });
    const clearMark = () => setListMark(null);
    return combine(
      autoScrollForElements({ element, canScroll: accepts }),
      dropTargetForElements({
        element,
        canDrop: isQueueDrag,
        getData: ({ input }) => ({
          [LIST_DROP]: resolveListDrop(
            element,
            wrapperRef.current,
            latest.current.items,
            input.clientY,
          ),
        }),
        onDrag: ({ self, location }) => {
          const drop = self.data[LIST_DROP] as ListDrop;
          const mark =
            location.current.dropTargets[0]?.element !== element || !drop
              ? null
              : drop.at === "end"
                ? "end"
                : `${drop.key}:${drop.edge}`;
          setListMark(mark);
        },
        onDragLeave: clearMark,
        onDrop: clearMark,
      }),
      monitorForElements({
        canMonitor: accepts,
        onDrop: ({ source, location }) => {
          const target = location.current.dropTargets[0];
          if (!target) return;
          const dragged = refDragOf(source.data);
          if (dragged && LIST_DROP in target.data) {
            const drop = target.data[LIST_DROP] as ListDrop;
            const { items: current, entries: queued } = latest.current;
            if (drop?.at === "end") {
              enqueueDropRef.current(dragged, "end");
            } else if (drop) {
              const over = current.find((item) => item.key === drop.key);
              const beforeId = over ? dropBeforeId(queued, over, drop.edge) : null;
              if (over)
                enqueueDropRef.current(dragged, beforeId === null ? "end" : { before: beforeId });
            }
            return;
          }
          const operation = extractInstruction(target.data)?.operation;
          if (operation !== "reorder-before" && operation !== "reorder-after") return;
          const { items: current, entries: queued } = latest.current;
          const over = current.find((item) => item.key === target.data.key);
          if (!over) return;
          const edge = operation === "reorder-before" ? "before" : "after";
          const beforeId = dropBeforeId(queued, over, edge);
          if (dragged) {
            enqueueDropRef.current(dragged, beforeId === null ? "end" : { before: beforeId });
            return;
          }
          const moving = current.find((item) => item.key === source.data.key);
          if (!moving) return;
          const ids = moving.kind === "heading" ? moving.entryIds : [moving.entry.id];
          playback.move(ids, beforeId);
        },
      }),
    );
  }, [scrollRef, playback, enqueueDropRef]);

  const rovingKey = (() => {
    const rendered = new Set(virtualItems.map((virtualItem) => items[virtualItem.index]?.key));
    const preferred =
      (focusKey !== null && rendered.has(focusKey) ? focusKey : null) ??
      items[currentItemIndex(items)]?.key;
    if (preferred !== undefined && rendered.has(preferred)) return preferred;
    return items[virtualItems[0]?.index ?? 0]?.key;
  })();

  const activate = (item: QueueListItem) => {
    if (item.kind === "heading") onToggleHeading(item.collapseKey);
    else if (!views.get(item.entry.id)?.unplayable) playback.jumpTo(item.entry.id);
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLElement>, index: number) => {
    if (event.target !== event.currentTarget) return;
    const container = scrollRef.current;
    const last = items.length - 1;
    const next =
      event.key === "ArrowDown"
        ? Math.min(index + 1, last)
        : event.key === "ArrowUp"
          ? Math.max(index - 1, 0)
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? last
              : null;
    if (next !== null) {
      event.preventDefault();
      const item = items[next];
      if (!item || !container) return;
      setFocusKey(item.key);
      focusVirtualItem(container, virtualizer, next, indexSelector(next));
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      const item = items[index];
      if (item) activate(item);
    }
  };

  const onRemove = (entryIds: readonly EntryId[]) => playback.remove(entryIds);
  const onOpenWorkPage = (workId: string) => openWorkPage(workId);

  const renderItem = (item: QueueListItem, index: number): ReactNode => {
    const common = {
      index,
      tabIndex: item.key === rovingKey ? 0 : -1,
      isPlaying,
      onFocusItem: setFocusKey,
      onKeyDown,
    };
    if (item.kind === "heading") {
      return (
        <QueueHeading
          {...common}
          heading={item}
          cachedWorkTitle={item.workId !== null ? titles.get(item.workId)?.work : undefined}
          views={views}
          onToggle={onToggleHeading}
          onRemove={onRemove}
          onOpenWorkPage={onOpenWorkPage}
        />
      );
    }
    const view = views.get(item.entry.id);
    if (!view) return null;
    return (
      <QueueRow
        {...common}
        row={item}
        view={view}
        isNew={newIds.has(item.entry.id)}
        onJump={playback.jumpTo}
        onPlayNext={(entryId) => playback.moveNext([entryId])}
        onRemove={onRemove}
        onOpenWorkPage={onOpenWorkPage}
      />
    );
  };

  return (
    <div ref={scrollRef} className="mle-queue__list" data-queue-list="">
      <div ref={wrapperRef} style={wrapperStyle}>
        {virtualItems.map((virtualItem) => {
          const item = items[virtualItem.index];
          if (!item) return null;
          const gapEdge = (["before", "after"] as const).find(
            (edge) => listMark === `${item.key}:${edge}`,
          );
          return (
            <div
              key={virtualItem.key}
              ref={virtualizer.measureElement}
              data-index={virtualItem.index}
              className={cn(
                "mle-queue__item",
                item.kind === "heading" && virtualItem.index > 0 && "is-gap",
              )}
              style={getItemStyle(virtualItem)}
            >
              {renderItem(item, virtualItem.index)}
              {gapEdge && <div className={cn("mle-queue__gap-line", `is-${gapEdge}`)} />}
            </div>
          );
        })}
      </div>
      <div className={cn("mle-queue__drop-end", listMark === "end" && "is-drop-end")} />
    </div>
  );
}
