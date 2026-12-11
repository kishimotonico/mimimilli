import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { dropTargetForElements } from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import type { HoverGroupTriggerHandlers } from "../../../shared/lib/useHoverGroupCoordinator";
import { cn } from "../../../shared/lib/cn";
import { useLatest } from "../../../shared/lib/useLatest";
import { I } from "../../../shared/ui/Icon";
import type { SidebarRow } from "../model/sidebarRows";
import { workDragIds } from "../../../widgets/work-list/model/workDrag";
import { workDropTargetData, type SidebarDrag } from "./useSidebarWorkDrop";

interface SidebarRowItemProps {
  row: SidebarRow;
  id: string;
  isActive: boolean;
  isOverlayOpen: boolean;
  /** 作品のドロップを受けるか。モバイル幅では受けない（ADR-0045） */
  workDropEnabled: boolean;
  /** 作品をドラッグしている間 */
  workDragging: SidebarDrag | null;
  onSelect: () => void;
  getTriggerHandlers: (key: string) => HoverGroupTriggerHandlers;
  openImmediately: (key: string) => void;
}

export default function SidebarRowItem({
  row,
  id,
  isActive,
  isOverlayOpen,
  workDropEnabled,
  workDragging,
  onSelect,
  getTriggerHandlers,
  openImmediately,
}: SidebarRowItemProps) {
  const ref = useRef<HTMLButtonElement>(null);
  const [workOver, setWorkOver] = useState(false);
  const workDrop = row.workDrop;
  const workDropRef = useLatest(workDrop);
  const acceptsWork = workDropEnabled && workDrop !== null;

  useEffect(() => {
    const element = ref.current;
    if (!element || !acceptsWork) return;
    const cleanup = dropTargetForElements({
      element,
      canDrop: ({ source }) => workDragIds(source.data) !== null && workDropRef.current !== null,
      getData: () => (workDropRef.current ? workDropTargetData(workDropRef.current) : {}),
      onDragEnter: () => setWorkOver(true),
      onDragLeave: () => setWorkOver(false),
      onDrop: () => setWorkOver(false),
    });
    return () => {
      cleanup();
      setWorkOver(false);
    };
  }, [acceptsWork, workDropRef]);

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (!row.hasQuickOverlay || isOverlayOpen) return;
    if (event.key === "ArrowRight") {
      event.preventDefault();
      openImmediately(row.id);
    }
  };

  const Icon = I[row.icon];
  return (
    <button
      ref={ref}
      id={id}
      type="button"
      data-sidebar-row={row.id}
      className={cn(
        "mll-sbrow",
        isActive && "is-on",
        workDragging === "work" && workDrop && "is-work-drop",
        (workDragging === "other" || (workDragging === "work" && !workDrop)) && "is-work-dim",
        workDragging === "work" && workOver && "is-work-over",
      )}
      aria-current={isActive ? "true" : undefined}
      aria-expanded={row.hasQuickOverlay ? isOverlayOpen : undefined}
      onClick={onSelect}
      onKeyDown={handleKeyDown}
      {...(row.hasQuickOverlay ? getTriggerHandlers(row.id) : undefined)}
    >
      <Icon size={15} />
      <span className="nm">{row.name}</span>
      {row.count !== null && (
        <span className={`ct ${row.countTone === "error" ? "is-error" : ""}`}>{row.count}</span>
      )}
      {row.hasQuickOverlay && <I.chev size={12} className="chev" />}
    </button>
  );
}
