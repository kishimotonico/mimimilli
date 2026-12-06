import { useMemo, useState, type CSSProperties } from "react";
import type { GroupValueItem } from "@mimimilli/shared";
import type { GroupValueHierarchyRow, GroupValueValueRow } from "../model/groupValueHierarchy";
import { GRID_COLUMN_GAP } from "../../../shared/lib/gridSizing";
import {
  firstFlatIndexOfRow,
  GRID_ARROW_KEYS,
  isGridArrowKey,
  rowIndexOfFlatIndex,
} from "../../../shared/lib/gridNavigation";
import type { IconName } from "../../../shared/ui/Icon";
import { selectFixedCoverThumbnailWidth } from "../../../entities/work/ui/coverThumbnailWidth";
import CoverCollage from "./CoverCollage";
import { useVirtualGrid } from "../../../shared/ui/useVirtualGrid";
import { useListKeyboardNav } from "../../../shared/ui/useListKeyboardNav";
import { useRovingIndex } from "../../../shared/ui/useRovingIndex";

// 値一覧の grid 表示（ADR-0012 §5）。代表カバー2×2コラージュ＋名前＋件数バッジのタイル。
// 列数・タイルサイズの計算は作品グリッド（WorkGrid）と同じ gridSizing を共有する。
// justified レイアウトは対象外（コラージュは常に正方形）。
// 入れ子タグ（名前順ソート時）は groupValueHierarchy.ts の階層行のうち値行だけをタイルにし、
// 実タグとして存在しない中間ノード（見出し）はタイル化できないため飛ばす。depth>0 のタイルは
// 親パスを小さいパンくずとして葉ラベルの上に添える。

const GRID_PADDING_START = 16;
const GRID_PADDING_END = 16;

/** 親パス（葉の1つ上の階層まで）。depth===0 なら親は無い。 */
function parentPathOf(row: GroupValueValueRow): string | null {
  const idx = row.path.lastIndexOf("/");
  return idx <= 0 ? null : row.path.slice(0, idx);
}

interface GroupValueGridProps {
  groupByLabel: string;
  rows: GroupValueHierarchyRow[];
  tileSize: number;
  fallbackIcon: IconName;
  resetKey: string;
  /** 値を選ぶとその値の作品一覧へ進む（ADR-0041）。修飾キーでも動きは同じ */
  onSelect: (item: GroupValueItem) => void;
}

export default function GroupValueGrid({
  groupByLabel,
  rows,
  tileSize,
  fallbackIcon,
  resetKey,
  onSelect,
}: GroupValueGridProps) {
  const items = useMemo(
    () => rows.filter((row): row is GroupValueValueRow => row.kind === "value"),
    [rows],
  );

  const {
    scrollRef,
    setGridEl: setGridElFromHook,
    columnCount,
    safeTileSize,
    virtualizer,
    virtualItems,
    wrapperStyle,
    getItemStyle,
  } = useVirtualGrid({
    itemCount: items.length,
    tileSize,
    resetKey,
    padding: { start: GRID_PADDING_START, end: GRID_PADDING_END },
  });

  const [gridEl, setGridEl] = useState<HTMLDivElement | null>(null);
  const setGridContainer = (el: HTMLDivElement | null) => {
    setGridElFromHook(el);
    setGridEl(el);
  };

  const collageRequestWidth = selectFixedCoverThumbnailWidth(
    safeTileSize / 2,
    window.devicePixelRatio,
  );

  // roving tabindexの現在位置。値の選択は多重（タグ集合）で「現在の1件」が無いため、
  // 作品グリッド（選択作品を対象にする）とは異なり、フォーカス移動
  // だけで独立管理する。
  const [activeState, setActiveState] = useState({ key: resetKey, index: -1 });
  // 切り替わったら描画中に -1 へ書き換える。ここで読むだけだと、A→B→A で前の位置が戻る
  if (activeState.key !== resetKey) setActiveState({ key: resetKey, index: -1 });
  const activeIndex = activeState.key === resetKey ? activeState.index : -1;
  const setActiveIndex = (index: number) => setActiveState({ key: resetKey, index });
  const rovingIndex = useRovingIndex({
    itemCount: items.length,
    targetIndex: activeIndex >= 0 ? activeIndex : null,
    virtualItems,
    toRowIndex: (flatIndex) => rowIndexOfFlatIndex(flatIndex, false, null, columnCount),
    firstFlatIndexOfRow: (rowIndex) => firstFlatIndexOfRow(rowIndex, false, null, columnCount),
  });

  const moveTileFocus = useListKeyboardNav({
    containerEl: gridEl,
    columnCount,
    items,
    onFocusItem: (_item, index) => setActiveIndex(index),
    virtualizer,
  });

  return (
    <div className="mll-grid-body">
      <div
        ref={scrollRef}
        className="mll-grid-scroll"
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- 値ボタン集合を名前付き集合として表す。fieldset等の代替タグは適合しない
        role="group"
        aria-label={`${groupByLabel}の一覧`}
      >
        <div ref={setGridContainer} className="mll-grid" style={wrapperStyle as CSSProperties}>
          {virtualItems.map((virtualRow) => {
            const start = virtualRow.index * columnCount;
            const rowItems = items.slice(start, start + columnCount);
            return (
              <div
                key={virtualRow.key}
                data-index={virtualRow.index}
                ref={virtualizer.measureElement}
                style={
                  {
                    ...getItemStyle(virtualRow),
                    display: "grid",
                    gridTemplateColumns: `repeat(${columnCount}, 1fr)`,
                    gap: `${GRID_COLUMN_GAP}px`,
                  } as CSSProperties
                }
              >
                {rowItems.map((row, localIndex) => {
                  const flatIndex = start + localIndex;
                  const parentPath = row.depth > 0 ? parentPathOf(row) : null;
                  return (
                    <div key={row.path} className="mll-vtile">
                      <button
                        type="button"
                        className="mll-vtile__main"
                        data-flat-index={flatIndex}
                        tabIndex={flatIndex === rovingIndex ? 0 : -1}
                        title={parentPath ? row.item.value : undefined}
                        onClick={() => onSelect(row.item)}
                        onKeyDown={(e) => {
                          if (!isGridArrowKey(e.key, GRID_ARROW_KEYS)) return;
                          e.preventDefault();
                          moveTileFocus(flatIndex, e.key);
                        }}
                      >
                        <CoverCollage
                          covers={row.item.covers}
                          fallbackIcon={fallbackIcon}
                          requestWidth={collageRequestWidth}
                        />
                        {parentPath && <span className="mll-vtile__breadcrumb">{parentPath}</span>}
                        <span className="mll-vtile__nm">{row.label}</span>
                        <span className="mll-vtile__badge">{row.item.count} 件</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
