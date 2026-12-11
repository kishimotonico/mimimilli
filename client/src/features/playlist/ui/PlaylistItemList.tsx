import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode, SetStateAction } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import type { PlaylistItemView } from "@mimimilli/shared";
import {
  EMPTY_WORK_SELECTION,
  extendToWork,
  intersectWorkSelection,
  selectAllWorks,
  selectOnlyWork,
  toggleWork,
  type WorkSelection,
} from "../../../entities/library/workSelection";
import { playerCoreAtom, playerQueueAtom } from "../../../entities/player/model/atoms";
import {
  isNowPlayingItem,
  type NowPlayingRef,
} from "../../../entities/playlist/model/playlistItems";
import { nextItemAfterRemoval } from "../../../entities/playlist/model/playlistItems";
import { cn } from "../../../shared/lib/cn";
import type { PlaylistItemsEditor } from "../model/usePlaylistItemsEditor";
import { usePlaylistItemDrag } from "../model/usePlaylistItemDrag";
import { openWorkPageAtom } from "../../../entities/work/model/navigationActions";
import { focusVirtualItem } from "../../../shared/lib/focusVirtualItem";
import {
  getNextGridIndex,
  isGridArrowKey,
  LIST_ARROW_KEYS,
} from "../../../shared/lib/gridNavigation";
import { MenuPopup, MotionContextMenu, useMotionMenu } from "../../../shared/ui/menu/MotionMenu";
import { useVirtualList } from "../../../shared/ui/useVirtualList";
import type { PlaylistPlayback } from "../model/usePlaylistPlayback";
import PlaylistItemMenuItems from "./PlaylistItemMenu";
import PlaylistItemRow, { type SelectModifiers } from "./PlaylistItemRow";

const ROW_HEIGHT = 42;
const ROW_GAP = 1;
const LIST_PADDING_TOP = 6;
const LIST_PADDING_BOTTOM = 80;

const indexSelector = (index: number) => `[data-index="${index}"][data-item-id]`;

/** 現在のキューの項目。ファイルは印の対象外 */
function useNowPlaying(): NowPlayingRef | null {
  const queue = useAtomValue(playerQueueAtom);
  return useMemo(() => {
    const entry = queue.entries.find((candidate) => candidate.id === queue.cursorId);
    if (!entry || entry.kind !== "track") return null;
    return { workId: entry.workId, trackId: entry.trackId, whole: entry.whole !== null };
  }, [queue.entries, queue.cursorId]);
}

interface PlaylistItemListProps {
  playlistId: string;
  items: readonly PlaylistItemView[];
  playback: PlaylistPlayback;
  editor: PlaylistItemsEditor;
  selection: WorkSelection;
  setSelection: (next: SetStateAction<WorkSelection>) => void;
  /** 元に戻したあとに、戻った項目を選ぶ */
  onRestored: (itemIds: string[]) => void;
  /** 一覧の上に置く見出し。一覧と一緒にスクロールする */
  header: ReactNode;
}

/** 項目の1本の縦の一覧。仮想化し、行を押すと選択、ダブルクリック・Enter・▶ でその行から再生する */
export default function PlaylistItemList({
  playlistId,
  items,
  playback,
  editor,
  selection,
  setSelection,
  onRestored,
  header,
}: PlaylistItemListProps) {
  const openWorkPage = useSetAtom(openWorkPageAtom);
  const now = useNowPlaying();
  const isPlaying = useAtomValue(playerCoreAtom).isPlaying;
  const [contextId, setContextId] = useState<string | null>(null);
  const order = useMemo(() => items.map((item) => item.id), [items]);
  const latest = useRef({ items, order, selection });
  latest.current = { items, order, selection };

  // 外された項目は選択から外す
  useEffect(() => {
    setSelection((current) => intersectWorkSelection(current, new Set(order)));
  }, [order, setSelection]);

  const [scrollMargin, setScrollMargin] = useState(0);
  const columnRef = useRef<HTMLDivElement>(null);
  const getItemKey = useCallback((index: number) => latest.current.order[index] ?? index, []);
  const { scrollRef, virtualizer, virtualItems, wrapperStyle, getItemStyle } = useVirtualList({
    count: items.length,
    estimateSize: ROW_HEIGHT,
    gap: ROW_GAP,
    getItemKey,
    overscan: 8,
    padding: { start: LIST_PADDING_TOP, end: LIST_PADDING_BOTTOM },
    scrollMargin,
  });

  useLayoutEffect(() => {
    const scroller = scrollRef.current;
    const column = columnRef.current;
    if (!scroller || !column) return;
    const measure = () =>
      setScrollMargin(
        Math.round(
          column.getBoundingClientRect().top -
            scroller.getBoundingClientRect().top +
            scroller.scrollTop,
        ),
      );
    measure();
    const observer = new ResizeObserver(measure);
    if (scroller.firstElementChild) observer.observe(scroller.firstElementChild);
    return () => observer.disconnect();
  }, [scrollRef]);

  const contextMenu = useMotionMenu({ positioning: { placement: "bottom-start", gutter: 2 } });

  const onSelect = useCallback(
    (id: string, { ctrlKey, metaKey, shiftKey }: SelectModifiers) => {
      setSelection((current) => {
        if (shiftKey) return extendToWork(current, latest.current.order, id);
        if (ctrlKey || metaKey) return toggleWork(current, id);
        return selectOnlyWork(id);
      });
    },
    [setSelection],
  );

  const [focusId, setFocusId] = useState<string | null>(null);
  const onFocusItem = useCallback((id: string) => setFocusId(id), []);

  // 外した・動かした直後に、次の一覧が描かれてからフォーカスを移す行
  const pendingFocus = useRef<string | null>(null);
  useEffect(() => {
    const id = pendingFocus.current;
    const container = scrollRef.current;
    if (id === null || !container) return;
    const index = order.indexOf(id);
    if (index < 0) return;
    pendingFocus.current = null;
    setFocusId(id);
    focusVirtualItem(container, virtualizer, index, indexSelector(index));
  }, [order, scrollRef, virtualizer]);

  const removeItems = useCallback(
    (targets: readonly PlaylistItemView[]) => {
      const ids = new Set(targets.map((item) => item.id));
      const next = nextItemAfterRemoval(latest.current.order, ids);
      pendingFocus.current = next;
      setSelection(next === null ? EMPTY_WORK_SELECTION : selectOnlyWork(next));
      void editor.remove(targets, { onRestored });
    },
    [editor, onRestored, setSelection],
  );

  const dragIdsFor = useCallback((grabbedId: string) => {
    const { order: ids, selection: selected } = latest.current;
    return selected.ids.has(grabbedId) ? ids.filter((id) => selected.ids.has(id)) : [grabbedId];
  }, []);
  const onMove = useCallback(
    (ids: readonly string[], before: string | null, grabbedId: string) => {
      pendingFocus.current = grabbedId;
      if (!latest.current.selection.ids.has(grabbedId)) setSelection(selectOnlyWork(grabbedId));
      void editor.move(ids, before);
    },
    [editor, setSelection],
  );
  const drag = usePlaylistItemDrag({
    scrollRef,
    playlistId,
    items,
    idsFor: dragIdsFor,
    onMove,
  });

  const onKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLElement>, index: number) => {
      if (event.target !== event.currentTarget || event.altKey) return;
      const { items: current, order: ids } = latest.current;
      const modified = event.ctrlKey || event.metaKey;
      if (event.key.toLowerCase() === "a" && modified && !event.shiftKey) {
        event.preventDefault();
        const focused = current[index]?.id ?? null;
        setSelection((previous) => selectAllWorks(previous, ids, focused));
        return;
      }
      if (event.key === "Delete") {
        event.preventDefault();
        const focused = current[index];
        const { selection: selected } = latest.current;
        const targets =
          focused && selected.ids.has(focused.id)
            ? current.filter((item) => selected.ids.has(item.id))
            : focused
              ? [focused]
              : [];
        removeItems(targets);
        return;
      }
      if (event.key === "Enter") {
        event.preventDefault();
        const item = current[index];
        if (item?.state === "ok") void playback.playItems(current, item.id);
        return;
      }
      if (!isGridArrowKey(event.key, LIST_ARROW_KEYS)) return;
      event.preventDefault();
      const next = getNextGridIndex(index, event.key, 1, current.length);
      const target = current[next];
      const container = scrollRef.current;
      if (!target || !container) return;
      setSelection((previous) =>
        event.shiftKey ? extendToWork(previous, ids, target.id) : selectOnlyWork(target.id),
      );
      focusVirtualItem(container, virtualizer, next, indexSelector(next));
    },
    [playback, scrollRef, virtualizer, removeItems, setSelection],
  );

  const targetsOf = (item: PlaylistItemView): readonly PlaylistItemView[] =>
    selection.ids.has(item.id)
      ? items.filter((candidate) => selection.ids.has(candidate.id))
      : [item];

  const menuItemsOf = (item: PlaylistItemView) => (
    <PlaylistItemMenuItems
      item={item}
      targets={targetsOf(item)}
      onPlayFrom={(from) => void playback.playItems(items, from.id)}
      onEnqueue={(targets, at) => void playback.enqueueItems(targets, at)}
      onOpenWorkPage={openWorkPage}
      onRemove={removeItems}
    />
  );

  const contextItem = items.find((item) => item.id === contextId) ?? null;
  const rowFocusKey =
    focusId !== null && virtualItems.some((row) => items[row.index]?.id === focusId)
      ? focusId
      : (items[virtualItems[0]?.index ?? 0]?.id ?? null);

  return (
    <div ref={scrollRef} className="h-full min-h-0 w-full overflow-y-auto" data-playlist-list="">
      <div className="mx-auto w-full max-w-[880px] px-10">
        {header}
        <MotionContextMenu
          handle={contextMenu}
          resolveTarget={(event) => {
            const row =
              event.target instanceof Element ? event.target.closest("[data-item-id]") : null;
            const id = row?.getAttribute("data-item-id") ?? null;
            if (id === null) return false;
            if (!latest.current.selection.ids.has(id)) setSelection(selectOnlyWork(id));
            setContextId(id);
            return true;
          }}
          returnFocusTo={() =>
            scrollRef.current?.querySelector<HTMLElement>(
              `[data-item-id="${CSS.escape(contextId ?? "")}"]`,
            ) ?? null
          }
          menu={<MenuPopup aria-label="項目">{contextItem && menuItemsOf(contextItem)}</MenuPopup>}
        >
          <div ref={columnRef}>
            <div style={wrapperStyle}>
              {virtualItems.map((virtualItem) => {
                const item = items[virtualItem.index];
                if (!item) return null;
                return (
                  <div
                    key={virtualItem.key}
                    className={cn(
                      "mll-plslot",
                      drag.dropSlot === virtualItem.index && "is-drop-before",
                      drag.dropSlot === items.length &&
                        virtualItem.index === items.length - 1 &&
                        "is-drop-after",
                    )}
                    style={{ ...getItemStyle(virtualItem), height: ROW_HEIGHT }}
                  >
                    <PlaylistItemRow
                      drag={drag.source}
                      dragging={drag.draggingIds?.has(item.id) ?? false}
                      item={item}
                      index={virtualItem.index}
                      tabIndex={item.id === rowFocusKey ? 0 : -1}
                      selected={selection.ids.has(item.id)}
                      cursor={selection.ids.size > 1 && selection.cursorId === item.id}
                      now={isNowPlayingItem(item, now)}
                      playing={isPlaying}
                      menuOpen={contextMenu.open && contextId === item.id}
                      onSelect={onSelect}
                      onPlay={(from) => void playback.playItems(items, from.id)}
                      onFocusItem={onFocusItem}
                      onKeyDown={onKeyDown}
                      menuItems={menuItemsOf(item)}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </MotionContextMenu>
      </div>
    </div>
  );
}
