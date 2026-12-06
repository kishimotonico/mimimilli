import { useCallback, type CSSProperties } from "react";
import type { WorkListItem } from "@mimimilli/shared";
import type { GridArrowKey } from "../../../shared/lib/gridNavigation";
import { usePlayWork } from "../../../entities/player/model/usePlayWork";
import type { ListNavMoveOptions } from "../../../shared/ui/useListKeyboardNav";
import WorkTile from "./WorkTile";
import type { WorkSelectModifiers } from "./useWorkListSelection";
import type { WorkDragSource } from "./useWorkDragSource";

export interface JustifiedRowEntry {
  work: WorkListItem;
  width: number;
  flatIndex: number;
}

interface WorkGridRowTileProps {
  selectedIds: ReadonlySet<string>;
  /** 2件以上選んでいるときの範囲の先端。それ以外は null */
  cursorId: string | null;
  playingWorkId: string | null;
  isPlaybackActive: boolean;
  safeTileSize: number;
  /** roving tabindexの現在位置（一覧全体でTabストップ1個にする） */
  rovingIndex: number;
  onWorkSelect: (id: string, modifiers: WorkSelectModifiers) => void;
  onTileArrowKey: (flatIndex: number, key: GridArrowKey, options: ListNavMoveOptions) => void;
  dragSource: WorkDragSource | null;
}

type WorkGridRowProps = WorkGridRowTileProps &
  (
    | {
        mode: "justified";
        rowHeight: number;
        entries: JustifiedRowEntry[];
      }
    | {
        mode: "square";
        columnCount: number;
        works: WorkListItem[];
        startIndex: number;
      }
  );

export default function WorkGridRow(props: WorkGridRowProps) {
  const {
    selectedIds,
    cursorId,
    playingWorkId,
    isPlaybackActive,
    safeTileSize,
    rovingIndex,
    onWorkSelect,
    onTileArrowKey,
    dragSource,
  } = props;
  const { playWork } = usePlayWork();
  const onPlay = useCallback((work: WorkListItem) => void playWork(work, 0), [playWork]);

  const tileProps = {
    safeTileSize,
    onSelect: onWorkSelect,
    onPlay,
    onArrowKey: onTileArrowKey,
    dragSource,
  };

  if (props.mode === "justified") {
    return (
      <div className="mll-grid-row">
        {props.entries.map((entry) => (
          <WorkTile
            key={entry.work.id}
            work={entry.work}
            flatIndex={entry.flatIndex}
            tabIndex={entry.flatIndex === rovingIndex ? 0 : -1}
            tileWidth={entry.width}
            coverHeight={props.rowHeight}
            isSelected={selectedIds.has(entry.work.id)}
            isCursor={entry.work.id === cursorId}
            isPlaying={entry.work.id === playingWorkId}
            // 再生・一時停止で描き直すのを再生中のタイルだけにするため、ほかには常に false を渡す
            isPlaybackActive={isPlaybackActive && entry.work.id === playingWorkId}
            {...tileProps}
          />
        ))}
      </div>
    );
  }

  return (
    <div
      className="mll-grid-row mll-grid-row--square"
      style={
        {
          display: "grid",
          gridTemplateColumns: `repeat(${props.columnCount}, 1fr)`,
          gap: `var(--grid-col-gap)`,
        } as CSSProperties
      }
    >
      {props.works.map((work, i) => {
        const flatIndex = props.startIndex + i;
        return (
          <WorkTile
            key={work.id}
            work={work}
            flatIndex={flatIndex}
            tabIndex={flatIndex === rovingIndex ? 0 : -1}
            isSelected={selectedIds.has(work.id)}
            isCursor={work.id === cursorId}
            isPlaying={work.id === playingWorkId}
            isPlaybackActive={isPlaybackActive && work.id === playingWorkId}
            {...tileProps}
          />
        );
      })}
    </div>
  );
}
