import type { ComponentProps } from "react";
import { cn } from "../../lib/cn";

/** サイドバーのスクロール領域。節が自分の中身をこれで包む。右クリックメニューやドラッグの自動スクロールが
 *  この要素を対象にするので、受け取った props（ref・イベントハンドラー・className）はそのまま div に渡す */
export default function SidebarScroll({ className, children, ...props }: ComponentProps<"div">) {
  return (
    <div {...props} className={cn("mll-sidebar__scroll", className)}>
      {children}
    </div>
  );
}
