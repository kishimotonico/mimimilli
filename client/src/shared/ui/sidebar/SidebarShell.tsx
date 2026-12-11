import type { ReactNode } from "react";

interface SidebarShellProps {
  /** nav のラベル（読み上げに使う） */
  label: string;
  /** スクロール領域の外、最下部に出すもの（統計など） */
  footer?: ReactNode;
  /** スクロール領域（SidebarScroll）と、その中の節 */
  children: ReactNode;
}

/** 左のサイドバーの外枠。中身の節は feature が持ち、app が組み合わせて渡す（ADR-0041） */
export default function SidebarShell({ label, footer, children }: SidebarShellProps) {
  return (
    <nav className="mll-sidebar" aria-label={label}>
      {children}
      {footer}
    </nav>
  );
}
