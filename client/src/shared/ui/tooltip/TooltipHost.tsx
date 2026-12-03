import { Tooltip, useTooltip } from "@ark-ui/react/tooltip";
import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { LAYER_GUTTER } from "../layer/layerPositioning";
import { TooltipHostContext } from "./tooltipContext";

/**
 * アプリに1つ置く Root。全トリガーが値（トリガー要素の DOM id）で共有し、内容は表示中のトリガー自身が描く。
 * Esc は消費しない（closeOnEscape: false）。表示中のツールチップは window の capture 段で閉じるだけで、
 * 伝播も既定動作も止めない。
 */
export default function TooltipHost({ children }: { children: ReactNode }) {
  const api = useTooltip({
    closeOnEscape: false,
    ids: { trigger: (value) => value ?? "" },
    positioning: { strategy: "fixed", gutter: LAYER_GUTTER },
  });

  const apiRef = useRef(api);
  const tabRef = useRef(false);
  useEffect(() => {
    apiRef.current = api;
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      tabRef.current = e.key === "Tab";
      if (e.key === "Escape" && apiRef.current.open) apiRef.current.setOpen(false);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === "Tab") tabRef.current = false;
    };
    const onPointerDown = () => {
      tabRef.current = false;
    };
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
      window.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, []);

  const value = useMemo(() => ({ api, isTabNavigation: () => tabRef.current }), [api]);

  return (
    <TooltipHostContext value={value}>
      <Tooltip.RootProvider value={api}>{children}</Tooltip.RootProvider>
    </TooltipHostContext>
  );
}
