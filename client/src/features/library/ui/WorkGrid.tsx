import { useCallback, useRef, useState } from "react";
import { useAtom, useAtomValue } from "jotai";
import { libraryGridLayoutModeAtom, libraryTileSizeAtom } from "../model/atoms";
import {
  playerIsPlayingOrLoadingAtom,
  playingWorkIdAtom,
} from "../../../entities/player/model/atoms";
import type { WorkResultsProps } from "./workResultsProps";
import { GRID_COLUMN_GAP, GRID_ROW_GAP, clampTileSize } from "../../../shared/lib/gridSizing";
import WorksEmptyState from "./WorksEmptyState";
import WorkContextMenu from "./WorkContextMenu";
import LoadMore from "./LoadMore";
import { useVirtualGrid } from "../../../shared/ui/useVirtualGrid";
import {
  GRID_DOCKED_BAR_EXTRA,
  GRID_PADDING_END_BASE,
  GRID_PADDING_START,
} from "./workGrid/constants";
import {
  useWorkGridJustifiedOptions,
  useWorkGridJustifiedRows,
} from "./workGrid/useWorkGridJustifiedLayout";
import { useWorkGridWheelZoom } from "./workGrid/useWorkGridWheelZoom";
import { useWorkResultsDismiss } from "./useWorkResultsDismiss";
import { useFocusListOnReturn } from "./useFocusListOnReturn";
import { useListKeyboardNav } from "../../../shared/ui/useListKeyboardNav";
import { useRovingIndex } from "./useRovingIndex";
import { useRevealSelectedWork } from "./useRevealSelectedWork";
import { useListKeyDownListener, useWorkListSelection } from "./useWorkListSelection";
import { firstFlatIndexOfRow, rowIndexOfFlatIndex } from "../../../shared/lib/gridNavigation";
import WorkGridVirtualContent from "./workGrid/WorkGridVirtualContent";
import { useWorkDragSource } from "./useWorkDragSource";

export default function WorkGrid({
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
  const playingWorkId = useAtomValue(playingWorkIdAtom) ?? null;
  const isPlaybackActive = useAtomValue(playerIsPlayingOrLoadingAtom);
  const [tileSize, setTileSize] = useAtom(libraryTileSizeAtom);
  const gridLayoutMode = useAtomValue(libraryGridLayoutModeAtom);
  const safeTileSize = clampTileSize(tileSize);
  const paneRef = useRef<HTMLElement>(null);
  const [gridEl, setGridEl] = useState<HTMLDivElement | null>(null);
  const paddingEnd = dockedBarActive
    ? GRID_PADDING_END_BASE + GRID_DOCKED_BAR_EXTRA
    : GRID_PADDING_END_BASE;
  const isJustified = gridLayoutMode === "justified";

  const justifiedOptions = useWorkGridJustifiedOptions({ works, isJustified, safeTileSize });

  const {
    scrollRef,
    setGridEl: setGridElFromHook,
    containerWidth,
    columnCount,
    safeTileSize: gridTileSize,
    justifiedLayout: justifiedVirtualLayout,
    virtualizer,
    virtualItems,
    wrapperStyle,
    getItemStyle,
  } = useVirtualGrid({
    itemCount: works.length,
    tileSize: safeTileSize,
    gap: { row: GRID_ROW_GAP, column: GRID_COLUMN_GAP },
    padding: { start: GRID_PADDING_START, end: paddingEnd },
    justified: justifiedOptions,
    infiniteScroll:
      hasNextPage && onLoadMore
        ? {
            hasNextPage,
            isFetchingNextPage,
            onLoadMore,
          }
        : undefined,
  });

  const { justifiedLayout, justifiedRows } = useWorkGridJustifiedRows({
    works,
    isJustified,
    justifiedVirtualLayout,
  });

  const setGridContainer = useCallback(
    (el: HTMLDivElement | null) => {
      setGridElFromHook(el);
      setGridEl(el);
    },
    [setGridElFromHook],
  );

  useWorkGridWheelZoom(paneRef, safeTileSize, setTileSize);
  useFocusListOnReturn(isPending, works.length, virtualItems.length);
  const [scrollEl, setScrollEl] = useState<HTMLDivElement | null>(null);
  const setScrollContainer = useCallback(
    (el: HTMLDivElement | null) => {
      scrollRef.current = el;
      setScrollEl(el);
    },
    [scrollRef],
  );
  useWorkResultsDismiss(count > 0, clear, scrollEl, ".mll-grid-tile");
  useListKeyDownListener(scrollEl, onListKeyDown);
  const moveTileFocus = useListKeyboardNav({
    containerEl: gridEl,
    justifiedTiles: isJustified ? (justifiedLayout?.tiles ?? null) : null,
    columnCount,
    items: works,
    onFocusItem: (work, _index, { extend }) => onCursorMove(work.id, extend === true),
    virtualizer,
  });

  // roving tabindexの現在位置。選択のカーソルがあればその位置、無ければ描画中の先頭行の
  // 先頭タイル（一覧全体でTabストップ1個、WorkListPaneと共通のロジック）。
  // ジャスティファイドでタイルが未計算の間は行が解決できず、先頭行へフォールバックする。
  const justifiedTiles = justifiedLayout?.tiles ?? null;
  const toRowIndex = (flatIndex: number) =>
    rowIndexOfFlatIndex(flatIndex, isJustified, justifiedTiles, columnCount);
  const selectedIndex = works.findIndex((w) => w.id === cursorId);
  const rovingIndex = useRovingIndex({
    itemCount: works.length,
    targetIndex: selectedIndex >= 0 ? selectedIndex : null,
    virtualItems,
    toRowIndex,
    firstFlatIndexOfRow: (rowIndex) =>
      firstFlatIndexOfRow(rowIndex, isJustified, justifiedTiles, columnCount),
  });
  useRevealSelectedWork({
    selectedWorkId: cursorId,
    resetKey: worksQueryKey,
    selectedIndex,
    selectedRowIndex: selectedIndex >= 0 ? toRowIndex(selectedIndex) : undefined,
    isLayoutReady: containerWidth > 0,
    virtualizer,
  });

  const rowTileProps = {
    selectedIds: selection.ids,
    cursorId: count >= 2 ? cursorId : null,
    playingWorkId,
    isPlaybackActive,
    safeTileSize: gridTileSize,
    rovingIndex,
    onWorkSelect: onItemSelect,
    onTileArrowKey: moveTileFocus,
    dragSource,
  };

  return (
    <section
      ref={paneRef}
      className={`mll-grid-pane ${isPending ? "is-pending" : ""}`}
      aria-label="作品グリッド"
    >
      <div className="mll-grid-body">
        <WorkContextMenu
          nav={nav}
          works={works}
          workIds={workIds}
          unregister={unregister}
          onSelectAll={() => selectAllWorks(null)}
        >
          <div
            ref={setScrollContainer}
            data-work-list
            tabIndex={works.length === 0 ? -1 : undefined}
            className="mll-grid-scroll outline-none"
          >
            {works.length === 0 ? (
              <WorksEmptyState
                variant="grid"
                nav={nav}
                searchQuery={searchQuery}
                onClearSearch={onClearSearch}
              />
            ) : (
              <WorkGridVirtualContent
                isJustified={isJustified}
                justifiedLayout={justifiedLayout}
                justifiedRows={justifiedRows}
                columnCount={columnCount}
                works={works}
                virtualItems={virtualItems}
                virtualizer={virtualizer}
                wrapperStyle={wrapperStyle}
                getItemStyle={getItemStyle}
                setGridContainer={setGridContainer}
                rowTileProps={rowTileProps}
              />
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
    </section>
  );
}
