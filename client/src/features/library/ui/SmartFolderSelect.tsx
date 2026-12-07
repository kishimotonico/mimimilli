import type { Ref } from "react";
import AppSelect, { type AppSelectOption } from "../../../shared/ui/AppSelect";

export type SmartFolderSelectOption = AppSelectOption;

interface SmartFolderSelectProps {
  label: string;
  value: string;
  options: SmartFolderSelectOption[];
  disabled?: boolean;
  triggerRef?: Ref<HTMLButtonElement>;
  onChange: (value: string) => void;
}

/** 保存・編集のダイアログのセレクト。見出しは FormRow が出すので、部品のラベルは読み上げ用に隠す。操作の列いっぱいに伸ばす */
export default function SmartFolderSelect(props: SmartFolderSelectProps) {
  return (
    <div className="mll-qf__select">
      <AppSelect {...props} hideLabel size="inline" triggerClassName="mll-ce__input" />
    </div>
  );
}
