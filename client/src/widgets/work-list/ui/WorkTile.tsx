import WithTooltip from "../../../shared/ui/tooltip/WithTooltip";
import { memo, useRef } from "react";
import type { WorkListItem } from "@mimimilli/shared";
import CoverImg from "../../../entities/work/ui/CoverImg";
import { getWorkStatusLabel } from "../../../entities/work/workStatusLabel";
import { I } from "../../../shared/ui/Icon";
import { cn } from "../../../shared/lib/cn";
import { selectCoverThumbnailWidth } from "../model/tileCoverThumbnailWidth";
import type { ListNavMoveOptions } from "../../../shared/ui/useListKeyboardNav";
import type { WorkSelectModifiers } from "./useWorkListSelection";
import { useWorkDraggable, type WorkDragSource } from "./useWorkDragSource";
import {
  isGridArrowKey,
  GRID_ARROW_KEYS,
  type GridArrowKey,
} from "../../../shared/lib/gridNavigation";

export interface WorkTileProps {
  work: WorkListItem;
  flatIndex: number;
  /** roving tabindexの現在位置と一致する場合だけ0（それ以外は-1）。
   *  一覧全体をTabストップ1個にする */
  tabIndex: 0 | -1;
  tileWidth?: number;
  coverHeight?: number;
  isSelected: boolean;
  /** 2件以上の選択の、範囲の先端 */
  isCursor?: boolean;
  isPlaying: boolean;
  isPlaybackActive: boolean;
  safeTileSize: number;
  onSelect: (id: string, modifiers: WorkSelectModifiers) => void;
  onPlay: (work: WorkListItem) => void;
  onArrowKey: (flatIndex: number, key: GridArrowKey, options: ListNavMoveOptions) => void;
  dragSource: WorkDragSource | null;
}

function WorkTile({
  work,
  flatIndex,
  tabIndex,
  tileWidth,
  coverHeight,
  isSelected,
  isCursor = false,
  isPlaying,
  isPlaybackActive,
  safeTileSize,
  onSelect,
  onPlay,
  onArrowKey,
  dragSource,
}: WorkTileProps) {
  const ref = useRef<HTMLButtonElement>(null);
  useWorkDraggable(ref, work.id, dragSource);
  const requestWidth = selectCoverThumbnailWidth(
    tileWidth ?? safeTileSize,
    window.devicePixelRatio,
  );
  const statusLabel = getWorkStatusLabel(work.status);
  const isPlayable = work.status === "ok";

  return (
    <button
      ref={ref}
      type="button"
      className={cn("mll-grid-tile", isSelected && "is-on", isCursor && "is-focused")}
      data-flat-index={flatIndex}
      data-work-id={work.id}
      tabIndex={tabIndex}
      aria-label={
        statusLabel
          ? `${work.title}を選択（${statusLabel}のため再生できません）`
          : `${work.title}を選択、Enterで再生`
      }
      aria-pressed={isSelected}
      style={tileWidth !== undefined ? { width: tileWidth } : undefined}
      onClick={(event) => onSelect(work.id, event)}
      onDoubleClick={() => {
        if (isPlayable) onPlay(work);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          if (isPlayable) onPlay(work);
          return;
        }
        if (!isGridArrowKey(event.key, GRID_ARROW_KEYS)) return;
        event.preventDefault();
        onArrowKey(flatIndex, event.key, { extend: event.shiftKey });
      }}
    >
      <span
        className="mll-grid-tile__cover"
        style={coverHeight !== undefined ? { height: coverHeight } : undefined}
      >
        <CoverImg
          id={work.id}
          title={work.title}
          cover={work.cover}
          fit="fill"
          radius={6}
          requestWidth={requestWidth}
          loading="lazy"
        />
        {statusLabel && (
          <WithTooltip content={statusLabel}>
            <span className="mll-grid-tile__status">
              <I.err size={12} />
            </span>
          </WithTooltip>
        )}
        {isPlaying && (
          <WithTooltip content={isPlaybackActive ? "再生中" : "一時停止中"}>
            <span
              className="mll-grid-tile__now inline-flex items-center gap-[1px]"
              aria-label={isPlaybackActive ? "再生中" : "一時停止中"}
            >
              {[6, 10, 8].map((height, i) => (
                <span
                  key={height}
                  aria-hidden="true"
                  className={cn(
                    "block w-[2px] origin-bottom rounded-[1px] bg-current motion-reduce:animate-none",
                    isPlaybackActive &&
                      "motion-safe:animate-[mll-eq-bar_840ms_ease-in-out_infinite]",
                  )}
                  style={{ height, animationDelay: `${i * 120}ms` }}
                />
              ))}
            </span>
          </WithTooltip>
        )}
      </span>
      <span className="mll-grid-tile__title">{work.title}</span>
      <span className="mll-grid-tile__circle">{work.circleName ?? "サークル不明"}</span>
    </button>
  );
}

export default memo(WorkTile);
