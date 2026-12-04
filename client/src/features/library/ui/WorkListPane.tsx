import { useCallback, useState } from "react";
import { useAtomValue } from "jotai";
import {
  playerIsPlayingOrLoadingAtom,
  playingWorkIdAtom,
} from "../../../entities/player/model/atoms";
import type { WorkResultsProps } from "./workResultsProps";
import { usePlayWork } from "../../../entities/player/model/usePlayWork";
import WorkRow from "./WorkRow";
import { useWorkDragSource } from "./useWorkDragSource";
import WorkContextMenu from "./WorkContextMenu";
import WorksEmptyState from "./WorksEmptyState";
import LoadMore from "./LoadMore";
import { useVirtualList } from "../../../shared/ui/useVirtualList";
import { useWorkResultsDismiss } from "./useWorkResultsDismiss";
import { useFocusListOnReturn } from "./useFocusListOnReturn";
import { useListKeyboardNav } from "../../../shared/ui/useListKeyboardNav";
import { useRovingIndex } from "./useRovingIndex";
import { useRevealSelectedWork } from "./useRevealSelectedWork";
import { useListKeyDownListener, useWorkListSelection } from "./useWorkListSelection";

// 作品一覧のリスト表示（list/grid のうち list）。ADR-0012 §3 によりレイアウトを固定し、
// 常に結果面全幅で表示する。

/** WorkRow の概算高さ（padding 上下 10px + カバー 32px） */
const WORK_ROW_ESTIMATE_SIZE = 42;
/** .mle-col__list の padding（has-docked-bar 時は virtualizer paddingEnd で末尾余白を確保） */
const LIST_PADDING_START = 4;
const LIST_PADDING_END_BASE = 4;
const LIST_DOCKED_BAR_EXTRA = 8;

export default function WorkListPane({
  nav,
  works,
  worksQueryKey,
  isPending = false,
  dockedBarActive = false,
  pagination: { hasNextPage = false, worksTotal, isFetchingNextPage = false, onLoadMore },
  emptyState: { searchQuery, onClearSearch },
  workIds,
  unregister,
}: WorkResultsProps) {
  const { selection, count, clear, onItemSelect, onCursorMove, onListKeyDown, selectAllWorks } =
    useWorkListSelection({ works, workIds, view: nav.view, onUnregister: unregister.start });
  const cursorId = selection.cursorId;
  const dragSource = useWorkDragSource(works);
  const { playWork } = usePlayWork();
  const playingWorkId = useAtomValue(playingWorkIdAtom);
  const isPlaybackActive = useAtomValue(playerIsPlayingOrLoadingAtom);
  const paddingEnd = dockedBarActive
    ? LIST_PADDING_END_BASE + LIST_DOCKED_BAR_EXTRA
    : LIST_PADDING_END_BASE;

  const measureElement = useCallback(() => WORK_ROW_ESTIMATE_SIZE, []);

  const getItemKey = useCallback((index: number) => works[index]?.id ?? index, [works]);

  const { scrollRef, virtualizer, virtualItems, wrapperStyle, getItemStyle } = useVirtualList({
    count: works.length,
    estimateSize: WORK_ROW_ESTIMATE_SIZE,
    gap: 1,
    padding: { start: LIST_PADDING_START, end: paddingEnd },
    overscan: 5,
    measureElement,
    getItemKey,
    infiniteScroll:
      hasNextPage && onLoadMore
        ? {
            hasNextPage,
            isFetchingNextPage,
            onLoadMore,
          }
        : undefined,
  });

  useFocusListOnReturn(isPending, works.length, virtualItems.length);
  useWorkResultsDismiss(count > 0, clear, scrollRef, ".mll-wrow");
  useListKeyDownListener(scrollRef, onListKeyDown);

  const [listEl, setListEl] = useState<HTMLDivElement | null>(null);
  const setListContainer = useCallback(
    (el: HTMLDivElement | null) => {
      scrollRef.current = el;
      setListEl(el);
    },
    [scrollRef],
  );
  const moveRowFocus = useListKeyboardNav({
    containerEl: listEl,
    columnCount: 1,
    items: works,
    onFocusItem: (work, _index, { extend }) => onCursorMove(work.id, extend === true),
    virtualizer,
  });

  // roving tabindexの現在位置。選択のカーソルがあればその位置、無ければ描画中の先頭行
  // （一覧全体でTabストップ1個、WorkGridと共通のロジック）。
  const selectedIndex = works.findIndex((w) => w.id === cursorId);
  const rovingIndex = useRovingIndex({
    itemCount: works.length,
    targetIndex: selectedIndex >= 0 ? selectedIndex : null,
    virtualItems,
    // リストは1件=virtualizerの1行なので恒等変換でよい
    toRowIndex: (index) => index,
    firstFlatIndexOfRow: (index) => index,
  });
  useRevealSelectedWork({
    selectedWorkId: cursorId,
    resetKey: worksQueryKey,
    selectedIndex,
    selectedRowIndex: selectedIndex >= 0 ? selectedIndex : undefined,
    isLayoutReady: true,
    virtualizer,
  });

  const renderWorkRow = useCallback(
    (index: number) => {
      const work = works[index];
      if (!work) return null;
      return (
        <WorkRow
          work={work}
          flatIndex={index}
          tabIndex={index === rovingIndex ? 0 : -1}
          isSelected={selection.ids.has(work.id)}
          isCursor={count >= 2 && work.id === cursorId}
          isPlaying={work.id === playingWorkId}
          isPlaybackActive={isPlaybackActive}
          onSelect={(modifiers) => onItemSelect(work.id, modifiers)}
          onPlay={() => void playWork(work, 0)}
          onArrowKey={moveRowFocus}
          dragSource={dragSource}
        />
      );
    },
    [
      dragSource,
      works,
      rovingIndex,
      selection,
      count,
      cursorId,
      playingWorkId,
      isPlaybackActive,
      onItemSelect,
      playWork,
      moveRowFocus,
    ],
  );

  return (
    <div className={`mle-col is-results ${isPending ? "is-pending" : ""}`}>
      <WorkContextMenu
        nav={nav}
        works={works}
        workIds={workIds}
        unregister={unregister}
        onSelectAll={() => selectAllWorks(null)}
      >
        <div
          ref={setListContainer}
          data-work-list
          tabIndex={works.length === 0 ? -1 : undefined}
          className="mle-col__list outline-none"
        >
          {works.length === 0 ? (
            <WorksEmptyState
              variant="list"
              nav={nav}
              searchQuery={searchQuery}
              onClearSearch={onClearSearch}
            />
          ) : (
            <div style={wrapperStyle}>
              {virtualItems.map((virtualRow) => (
                <div
                  key={virtualRow.key}
                  data-index={virtualRow.index}
                  ref={virtualizer.measureElement}
                  style={getItemStyle(virtualRow)}
                >
                  {renderWorkRow(virtualRow.index)}
                </div>
              ))}
            </div>
          )}
          {hasNextPage && onLoadMore && (
            <LoadMore
              loadedCount={works.length}
              totalCount={worksTotal}
              isFetching={isFetchingNextPage}
              onLoadMore={onLoadMore}
            />
          )}
        </div>
      </WorkContextMenu>
    </div>
  );
}
