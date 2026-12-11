import { createContext, useContext, useRef, type ComponentProps, type RefObject } from "react";
import { cn } from "../../lib/cn";

const SidebarScrollContext = createContext<RefObject<HTMLDivElement | null> | null>(null);

/** サイドバーのスクロール要素。ドラッグの自動スクロールが対象にする */
export function useSidebarScrollRef(): RefObject<HTMLDivElement | null> {
  const ref = useContext(SidebarScrollContext);
  if (!ref) throw new Error("SidebarScroll の中で使う");
  return ref;
}

/** サイドバーのスクロール領域。節をまとめて1本で包む */
export default function SidebarScroll({
  className,
  children,
  ref,
  ...props
}: ComponentProps<"div">) {
  const ownRef = useRef<HTMLDivElement | null>(null);
  return (
    <div
      {...props}
      ref={(el) => {
        ownRef.current = el;
        if (typeof ref === "function") ref(el);
        else if (ref) ref.current = el;
      }}
      className={cn("mll-sidebar__scroll", className)}
    >
      <SidebarScrollContext.Provider value={ownRef}>{children}</SidebarScrollContext.Provider>
    </div>
  );
}
