import type { ReactNode } from "react";
import { InverseTooltipContext } from "./tooltipContext";

/** 暗い面の中のツールチップを、地と文字を反転して出す */
export default function InverseTooltips({ children }: { children: ReactNode }) {
  return <InverseTooltipContext value={true}>{children}</InverseTooltipContext>;
}
