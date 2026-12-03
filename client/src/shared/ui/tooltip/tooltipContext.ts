import { createContext } from "react";
import type { UseTooltipReturn } from "@ark-ui/react/tooltip";

export interface TooltipHostValue {
  api: UseTooltipReturn;
  /** 直前の操作が Tab（Shift+Tab）か。フォーカスで開くのはこのときだけ */
  isTabNavigation: () => boolean;
}

export const TooltipHostContext = createContext<TooltipHostValue | null>(null);

/** 集中モードなど暗い面の中。ツールチップの地と文字を反転する */
export const InverseTooltipContext = createContext(false);
