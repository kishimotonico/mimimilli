import type { ComponentProps, ReactNode } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { cn } from "../../../shared/lib/cn";
import {
  setSidebarSectionCollapsedAtom,
  sidebarCollapsedAtom,
} from "../../../shared/model/sidebarCollapsedAtom";
import { I } from "../../../shared/ui/Icon";

interface SidebarSectionProps extends Omit<ComponentProps<"section">, "title"> {
  /** 畳んだかどうかを端末に覚えるときのキー */
  sectionId: string;
  title: string;
  /** 編集の状態。見出しの右が「完了」だけになる */
  editing: boolean;
  onDone: () => void;
  /** 見出しの右の ＋・✎。畳んでいても出し、押したら節を開く */
  actions: ReactNode;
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
  children,
  className,
  ...props
}: SidebarSectionProps) {
  const collapsedIds = useAtomValue(sidebarCollapsedAtom);
  const setCollapsed = useSetAtom(setSidebarSectionCollapsedAtom);
  const collapsed = collapsedIds.includes(sectionId);

  return (
    <section
      {...props}
      className={cn("mll-sidebar__sec", className)}
      data-sidebar-section={sectionId}
    >
      <div className="mll-sidebar__hd">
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
