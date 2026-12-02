import { useLayoutEffect, type ReactNode, type RefObject } from "react";
import { Tabs, useTabs } from "@ark-ui/react/tabs";
import { isScanTabKey, type ScanTabKey } from "./types";

interface ScanTabsRootProps {
  value: ScanTabKey | null;
  onValueChange: (tab: ScanTabKey) => void;
  /** 立てると、次の描画で選択中のタブへフォーカスを移して下ろす */
  focusSelectedRef: RefObject<boolean>;
  children: ReactNode;
}

/** Tabs の machine をここに閉じ、タブのフォーカス移動でパネル側（children）を描き直さない */
export default function ScanTabsRoot({
  value,
  onValueChange,
  focusSelectedRef,
  children,
}: ScanTabsRootProps) {
  const tabs = useTabs({
    value,
    onValueChange: ({ value: next }) => {
      if (isScanTabKey(next)) onValueChange(next);
    },
    orientation: "vertical",
    activationMode: "manual",
    loopFocus: true,
  });
  useLayoutEffect(() => {
    if (!focusSelectedRef.current) return;
    focusSelectedRef.current = false;
    tabs.focus();
  });
  return (
    <Tabs.RootProvider
      value={tabs}
      lazyMount
      unmountOnExit
      className="flex min-h-0 flex-1 overflow-hidden"
    >
      {children}
    </Tabs.RootProvider>
  );
}
