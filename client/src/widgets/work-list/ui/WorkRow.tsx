import { memo, useRef } from "react";
import WithTooltip from "../../../shared/ui/tooltip/WithTooltip";
import type { WorkListItem } from "@mimimilli/shared";
import CoverImg from "../../../entities/work/ui/CoverImg";
import { selectFixedCoverThumbnailWidth } from "../../../entities/work/ui/coverThumbnailWidth";
import { getWorkStatusLabel } from "../../../entities/work/workStatusLabel";
import { I } from "../../../shared/ui/Icon";
import { formatDuration } from "../../../shared/lib/format";
import { cn } from "../../../shared/lib/cn";
import {
  isGridArrowKey,
  LIST_ARROW_KEYS,
  type GridArrowKey,
} from "../../../shared/lib/gridNavigation";
import type { ListNavMoveOptions } from "../../../shared/ui/useListKeyboardNav";
import type { WorkSelectModifiers } from "./useWorkListSelection";
import { useWorkDraggable, type WorkDragSource } from "./useWorkDragSource";

interface WorkRowProps {
  work: WorkListItem;
  flatIndex: number;
  /** roving tabindexの現在位置と一致する場合だけ0（それ以外は-1）。
   *  一覧全体をTabストップ1個にする */
  tabIndex: 0 | -1;
  isSelected: boolean;
  /** 2件以上の選択の、範囲の先端 */
  isCursor?: boolean;
  isPlaying?: boolean;
  isPlaybackActive?: boolean;
  onSelect: (id: string, modifiers: WorkSelectModifiers) => void;
  onPlay: (work: WorkListItem) => void;
  onArrowKey: (flatIndex: number, key: GridArrowKey, options: ListNavMoveOptions) => void;
  dragSource: WorkDragSource | null;
}

function WorkRow({
  work,
  flatIndex,
  tabIndex,
  isSelected,
  isCursor = false,
  isPlaying,
  isPlaybackActive,
  onSelect,
  onPlay,
  onArrowKey,
  dragSource,
}: WorkRowProps) {
  const ref = useRef<HTMLButtonElement>(null);
  useWorkDraggable(ref, work.id, dragSource);
  const sub = [
    work.circleName,
    work.trackCount > 0 ? `${work.trackCount}tr` : null,
    work.totalDurationSec !== null && work.totalDurationSec > 0
      ? (formatDuration(work.totalDurationSec) ?? null)
      : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const statusLabel = getWorkStatusLabel(work.status);
  const isPlayable = work.status === "ok";

  return (
    <button
      ref={ref}
      type="button"
      className={cn("mll-wrow", isSelected && "is-on", isCursor && "is-focused")}
      data-flat-index={flatIndex}
      data-work-id={work.id}
      tabIndex={tabIndex}
      aria-label={
        statusLabel
          ? `${work.title}を選択（${statusLabel}のため再生できません）`
          : `${work.title}を選択、Enterで再生`
      }
      aria-pressed={isSelected}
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
        if (!isGridArrowKey(event.key, LIST_ARROW_KEYS)) return;
        event.preventDefault();
        onArrowKey(flatIndex, event.key, { extend: event.shiftKey });
      }}
    >
      <div className="mll-wrow__cv">
        <CoverImg
          id={work.id}
          title={work.title}
          cover={work.cover}
          size={32}
          radius={4}
          requestWidth={selectFixedCoverThumbnailWidth(32, window.devicePixelRatio)}
          loading="lazy"
        />
      </div>
      <div className="mll-wrow__body">
        <span className="mll-wrow__title">
          {statusLabel && (
            <WithTooltip content={statusLabel}>
              <span className="mll-wrow__status">
                <I.err size={11} />
              </span>
            </WithTooltip>
          )}
          {work.title}
        </span>
        {sub && <span className="mll-wrow__sub">{sub}</span>}
      </div>
      <div className="mll-wrow__meta">
        {isPlaying && (
          <WithTooltip content={isPlaybackActive ? "再生中" : "一時停止中"}>
            <span
              className="now inline-flex items-center gap-[1px]"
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
        {!isPlaying && work.bookmarked && (
          <span className="fav">
            <I.starF size={10} />
          </span>
        )}
      </div>
    </button>
  );
}

export default memo(WorkRow);
