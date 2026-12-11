import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import type { PlaylistItemView } from "@mimimilli/shared";
import {
  EMPTY_WORK_SELECTION,
  extendToWork,
  intersectWorkSelection,
  moveWorkCursor,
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
  items: readonly PlaylistItemView[];
  playback: PlaylistPlayback;
}

/** 項目の1本の縦の一覧。仮想化し、行を押すと選択、ダブルクリック・Enter・▶ でその行から再生する */
export default function PlaylistItemList({ items, playback }: PlaylistItemListProps) {
  const openWorkPage = useSetAtom(openWorkPageAtom);
  const now = useNowPlaying();
  const isPlaying = useAtomValue(playerCoreAtom).isPlaying;
  const [selection, setSelection] = useState<WorkSelection>(EMPTY_WORK_SELECTION);
  const [contextId, setContextId] = useState<string | null>(null);
  const order = useMemo(() => items.map((item) => item.id), [items]);
  const latest = useRef({ items, order, selection });
  latest.current = { items, order, selection };

  // 外された項目は選択から外す
  useEffect(() => {
    setSelection((current) => intersectWorkSelection(current, new Set(order)));
  }, [order]);

  const getItemKey = useCallback((index: number) => latest.current.order[index] ?? index, []);
  const { scrollRef, virtualizer, virtualItems, wrapperStyle, getItemStyle } = useVirtualList({
    count: items.length,
    estimateSize: ROW_HEIGHT,
    gap: ROW_GAP,
    getItemKey,
    overscan: 8,
  });

  const contextMenu = useMotionMenu({ positioning: { placement: "bottom-start", gutter: 2 } });

  const onSelect = useCallback((id: string, { ctrlKey, metaKey, shiftKey }: SelectModifiers) => {
    setSelection((current) => {
      if (shiftKey) return extendToWork(current, latest.current.order, id);
      if (ctrlKey || metaKey) return toggleWork(current, id);
      return selectOnlyWork(id);
    });
  }, []);

  const [focusId, setFocusId] = useState<string | null>(null);
  const onFocusItem = useCallback((id: string) => {
    setFocusId(id);
    setSelection((current) => moveWorkCursor(current, id));
  }, []);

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
    [playback, scrollRef, virtualizer],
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
    />
  );

  const contextItem = items.find((item) => item.id === contextId) ?? null;
  const rowFocusKey =
    focusId !== null && virtualItems.some((row) => items[row.index]?.id === focusId)
      ? focusId
      : (items[virtualItems[0]?.index ?? 0]?.id ?? null);

  return (
    <MotionContextMenu
      handle={contextMenu}
      resolveTarget={(event) => {
        const row = event.target instanceof Element ? event.target.closest("[data-item-id]") : null;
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
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto" data-playlist-list="">
        <div className="mx-auto w-full max-w-[880px] px-10 pt-1.5 pb-20">
          <div style={wrapperStyle}>
            {virtualItems.map((virtualItem) => {
              const item = items[virtualItem.index];
              if (!item) return null;
              return (
                <div
                  key={virtualItem.key}
                  style={{ ...getItemStyle(virtualItem), height: ROW_HEIGHT }}
                >
                  <PlaylistItemRow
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
      </div>
    </MotionContextMenu>
  );
}
