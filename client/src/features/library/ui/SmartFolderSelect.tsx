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

/** 検索の保存ダイアログのフィールド。`.mll-fld` の直下に置き、ラベルと入力を並べる */
export default function SmartFolderSelect(props: SmartFolderSelectProps) {
  return <AppSelect {...props} size="field" />;
}
