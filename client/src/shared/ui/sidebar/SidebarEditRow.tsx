import WithTooltip from "../tooltip/WithTooltip";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { combine } from "@atlaskit/pragmatic-drag-and-drop/combine";
import {
  draggable,
  dropTargetForElements,
} from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import {
  attachInstruction,
  extractInstruction,
} from "@atlaskit/pragmatic-drag-and-drop-hitbox/list-item";
import { cn } from "../../lib/cn";
import { I, type IconName } from "../Icon";
import type { ReorderOperation } from "./model/reorder";
import SidebarNameInput from "./SidebarNameInput";

interface SidebarEditRowProps {
  id: string;
  name: string;
  icon: IconName;
  /** 節ごとのドラッグの種類。ほかの節の行は受けない */
  dragType: string;
  /** 同じ値の行の間だけ並べ替えられる。値が違う行へは落とせず、線も出さない */
  group?: string;
  /** 名前の右に残す印 */
  mark?: ReactNode;
  canRemove: boolean;
  /** ✎ の名前。ダイアログで編集するなら「編集」、その場で直すなら「名前を変更」 */
  editLabel?: string;
  /** ✎ の読み上げ名。省略時は「「名前」を編集」 */
  editAriaLabel?: string;
  /** モバイル幅ではドラッグを出さない（ADR-0042） */
  draggableEnabled: boolean;
  /** 並べ替えの保存中。グリップは残し、次のドラッグだけ受け付けない */
  dragLocked: boolean;
  /** 名前をその場で入力している間の確定と取り消し。null なら表示 */
  renaming: { onCommit: (name: string) => void; onCancel: () => void } | null;
  onEdit: () => void;
  onRemove: () => void;
}

/** 編集の状態の行。グリップでなく行全体がドラッグ元で、上半分・下半分で前後を決める */
export default function SidebarEditRow({
  id,
  name,
  icon,
  dragType,
  group,
  mark,
  canRemove,
  editLabel = "編集",
  editAriaLabel,
  draggableEnabled,
  dragLocked,
  renaming,
  onEdit,
  onRemove,
}: SidebarEditRowProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const [drop, setDrop] = useState<ReorderOperation | null>(null);
  const renamingNow = renaming !== null;

  useEffect(() => {
    const element = ref.current;
    if (!element || !draggableEnabled || dragLocked || renamingNow) return;
    return combine(
      draggable({
        element,
        getInitialData: () => ({ type: dragType, id, group }),
        onDragStart: () => setDragging(true),
        onDrop: () => setDragging(false),
      }),
      dropTargetForElements({
        element,
        canDrop: ({ source }) =>
          source.data.type === dragType && source.data.id !== id && source.data.group === group,
        getData: ({ input, element: target }) =>
          attachInstruction(
            { type: dragType, id },
            {
              input,
              element: target,
              operations: { "reorder-before": "available", "reorder-after": "available" },
            },
          ),
        onDrag: ({ self }) => {
          const operation = extractInstruction(self.data)?.operation;
          setDrop(
            operation === "reorder-before" || operation === "reorder-after" ? operation : null,
          );
        },
        onDragLeave: () => setDrop(null),
        onDrop: () => setDrop(null),
      }),
    );
  }, [id, dragType, group, draggableEnabled, dragLocked, renamingNow]);

  const Icon = I[icon];
  return (
    <div
      ref={ref}
      className={cn(
        "mll-sbrow is-editing",
        renamingNow && "is-input",
        dragging && "is-dragging",
        drop === "reorder-before" && "is-drop-before",
        drop === "reorder-after" && "is-drop-after",
      )}
      data-edit-row={id}
    >
      {draggableEnabled && <I.grip size={13} className="grip" />}
      <Icon size={15} />
      {renaming ? (
        <SidebarNameInput
          initial={name}
          label={`「${name}」の名前`}
          onCommit={renaming.onCommit}
          onCancel={renaming.onCancel}
        />
      ) : (
        <>
          <span className="nm">{name}</span>
          {mark}
          <WithTooltip content={editLabel}>
            <button
              type="button"
              className="act"
              aria-label={editAriaLabel ?? `「${name}」を編集`}
              onClick={onEdit}
            >
              <I.edit size={13} />
            </button>
          </WithTooltip>
          {canRemove ? (
            <WithTooltip content="削除">
              <button
                type="button"
                className="act"
                aria-label={`「${name}」を削除`}
                onClick={onRemove}
              >
                <I.trash size={13} />
              </button>
            </WithTooltip>
          ) : (
            <span className="act is-empty" aria-hidden="true" />
          )}
        </>
      )}
    </div>
  );
}
