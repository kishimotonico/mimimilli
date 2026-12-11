// 編集中のサイドバーの行の並べ替え。ドロップ先の指示から新しい ID 列を作り、編集の口へ渡す。
// 保存中は true を返し、呼び出し側は次のドラッグを出さない。

import { useEffect, useRef, useState } from "react";
import { monitorForElements } from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import { extractInstruction } from "@atlaskit/pragmatic-drag-and-drop-hitbox/list-item";
import type { ReorderOperation } from "../model/reorder";

interface SidebarReorderOptions {
  enabled: boolean;
  /** 節ごとのドラッグの種類。ほかの節の行は見ない */
  dragType: string;
  /** 動かした結果の ID 列。動かせないときは null */
  computeOrder: (
    sourceId: string,
    targetId: string,
    operation: ReorderOperation,
  ) => string[] | null;
  reorder: (ids: string[]) => Promise<void>;
  onDragStart: () => void;
}

export function useSidebarReorder({
  enabled,
  dragType,
  computeOrder,
  reorder,
  onDragStart,
}: SidebarReorderOptions): { saving: boolean } {
  const [saving, setSaving] = useState(false);
  const latest = useRef({ computeOrder, reorder, onDragStart });
  latest.current = { computeOrder, reorder, onDragStart };

  useEffect(() => {
    if (!enabled) return;
    return monitorForElements({
      canMonitor: ({ source }) => source.data.type === dragType,
      onDragStart: () => latest.current.onDragStart(),
      onDrop: ({ source, location }) => {
        const target = location.current.dropTargets[0];
        if (!target) return;
        const operation = extractInstruction(target.data)?.operation;
        if (operation !== "reorder-before" && operation !== "reorder-after") return;
        const next = latest.current.computeOrder(
          String(source.data.id),
          String(target.data.id),
          operation,
        );
        if (!next) return;
        setSaving(true);
        void latest.current.reorder(next).finally(() => setSaving(false));
      },
    });
  }, [enabled, dragType]);

  return { saving };
}
