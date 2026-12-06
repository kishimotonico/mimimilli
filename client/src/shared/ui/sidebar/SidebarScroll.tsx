import type { ComponentProps } from "react";

/** サイドバーのスクロール領域。節が自分の中身をこれで包む。右クリックメニューやドラッグの自動スクロールが
 *  この要素を対象にするので、受け取った props（ref・イベントハンドラー）はそのまま div に渡す */
export default function SidebarScroll({ children, ...props }: ComponentProps<"div">) {
  return (
    <div {...props} className="mll-sidebar__scroll">
      {children}
    </div>
  );
}
