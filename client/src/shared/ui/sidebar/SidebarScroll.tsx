import type { ReactNode, Ref } from "react";

interface SidebarScrollProps {
  ref?: Ref<HTMLDivElement>;
  children: ReactNode;
}

/** サイドバーのスクロール領域。節が自分の中身をこれで包む（右クリックメニューやドラッグの自動スクロールが対象にする） */
export default function SidebarScroll({ ref, children }: SidebarScrollProps) {
  return (
    <div ref={ref} className="mll-sidebar__scroll">
      {children}
    </div>
  );
}
