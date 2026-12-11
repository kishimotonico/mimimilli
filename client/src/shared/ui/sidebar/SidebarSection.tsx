import { useEffect, useRef, type ComponentProps, type ReactNode } from "react";
import { dropTargetForElements } from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import { useAtomValue, useSetAtom } from "jotai";
import { cn } from "../../lib/cn";
import { useLatest } from "../../lib/useLatest";
import { I } from "../Icon";
import { setSidebarSectionCollapsedAtom, sidebarCollapsedAtom } from "./model/sidebarCollapsedAtom";

export const SIDEBAR_DRAG_OPEN_MS = 500;

interface SidebarSectionProps extends Omit<ComponentProps<"section">, "title"> {
  /** 畳んだかどうかを端末に覚えるときのキー */
  sectionId: string;
  title: string;
  /** 編集の状態。見出しの右が「完了」だけになる */
  editing: boolean;
  onDone: () => void;
  /** 見出しの右の ＋・✎。畳んでいても出し、押したら節を開く */
  actions: ReactNode;
  /** 畳んだ節の見出しの上でこのドラッグが止まったら節を開く。開いた状態は保存する */
  opensOnDrag?: (data: Record<string | symbol, unknown>) => boolean;
  /** 行の一覧。畳んでいる間は描かない */
  children: ReactNode;
}

/** サイドバーの節。見出し（押すと畳む・開く）・＋・✎・行の一覧を持つ。節を足すときもこの部品に載せる（ADR-0053） */
export default function SidebarSection({
  sectionId,
  title,
  editing,
  onDone,
  actions,
  opensOnDrag,
  children,
  className,
  ...props
}: SidebarSectionProps) {
  const collapsedIds = useAtomValue(sidebarCollapsedAtom);
  const setCollapsed = useSetAtom(setSidebarSectionCollapsedAtom);
  const collapsed = collapsedIds.includes(sectionId);
  const headerRef = useRef<HTMLDivElement>(null);
  const opensOnDragRef = useLatest(opensOnDrag);
  const canOpenByDrag = opensOnDrag !== undefined;

  useEffect(() => {
    const header = headerRef.current;
    if (!header || !collapsed || !canOpenByDrag) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = () => {
      clearTimeout(timer);
      timer = undefined;
    };
    const cleanup = dropTargetForElements({
      element: header,
      canDrop: ({ source }) => opensOnDragRef.current?.(source.data) ?? false,
      onDragEnter: () => {
        stop();
        timer = setTimeout(
          () => setCollapsed({ id: sectionId, collapsed: false }),
          SIDEBAR_DRAG_OPEN_MS,
        );
      },
      onDragLeave: stop,
      onDrop: stop,
    });
    return () => {
      cleanup();
      stop();
    };
  }, [collapsed, canOpenByDrag, sectionId, setCollapsed, opensOnDragRef]);

  return (
    <section
      {...props}
      className={cn("mll-sidebar__sec", className)}
      data-sidebar-section={sectionId}
    >
      <div ref={headerRef} className="mll-sidebar__hd">
        <button
          type="button"
          className="mll-sidebar__title"
          aria-expanded={!collapsed}
          onClick={() => setCollapsed({ id: sectionId, collapsed: !collapsed })}
        >
          <span>{title}</span>
          <I.disclosure size={8} className={cn("tri", !collapsed && "is-open")} />
        </button>
        {editing ? (
          <button type="button" className="mll-sidebar__done" onClick={onDone}>
            完了
          </button>
        ) : (
          // oxlint-disable-next-line jsx-a11y/no-static-element-interactions, jsx-a11y/click-events-have-key-events -- ＋・✎ のボタンの押下を捕まえて節を開くだけで、操作はボタン自身が受ける
          <div
            className="mll-sidebar__acts"
            onClickCapture={() => {
              if (collapsed) setCollapsed({ id: sectionId, collapsed: false });
            }}
          >
            {actions}
          </div>
        )}
      </div>
      {!collapsed && <div className="mll-sidebar__rows">{children}</div>}
    </section>
  );
}
