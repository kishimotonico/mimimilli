import { useEffect, useRef, type ComponentProps } from "react";
import { autoScrollForElements } from "@atlaskit/pragmatic-drag-and-drop-auto-scroll/element";
import { cn } from "../../lib/cn";
import { useLatest } from "../../lib/useLatest";

interface SidebarScrollProps extends ComponentProps<"div"> {
  /** ドラッグ中に端でスクロールさせるドラッグか。省略すると自動スクロールしない */
  canAutoScroll?: (data: Record<string | symbol, unknown>) => boolean;
}

/** サイドバーのスクロール領域。節をまとめて1本で包み、ドラッグの自動スクロールを受け持つ */
export default function SidebarScroll({
  className,
  children,
  ref,
  canAutoScroll,
  ...props
}: SidebarScrollProps) {
  const ownRef = useRef<HTMLDivElement | null>(null);
  const enabled = canAutoScroll !== undefined;
  const canAutoScrollRef = useLatest(canAutoScroll);

  useEffect(() => {
    const element = ownRef.current;
    if (!enabled || !element) return;
    return autoScrollForElements({
      element,
      canScroll: ({ source }) => canAutoScrollRef.current?.(source.data) ?? false,
    });
  }, [enabled, canAutoScrollRef]);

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
      {children}
    </div>
  );
}
