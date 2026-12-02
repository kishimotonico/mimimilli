import { useImperativeHandle, type ReactNode, type Ref } from "react";
import { Tabs, useTabs } from "@ark-ui/react/tabs";
import { isScanTabKey, type ScanTabKey } from "./types";

export interface ScanTabsHandle {
  /** 選択中のタブへフォーカスを移す。選択を変えた直後は flushSync のあとで呼ぶ */
  focusSelected: () => void;
}

interface ScanTabsRootProps {
  value: ScanTabKey | null;
  onValueChange: (tab: ScanTabKey) => void;
  handleRef: Ref<ScanTabsHandle>;
  children: ReactNode;
}

/** 縦タブの設定（vertical・manual・loopFocus）を持つ。選択中のタブへフォーカスを移す口を出し、onValueChange を ScanTabKey に絞る */
export default function ScanTabsRoot({
  value,
  onValueChange,
  handleRef,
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
  useImperativeHandle(handleRef, () => ({ focusSelected: () => tabs.focus() }));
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
