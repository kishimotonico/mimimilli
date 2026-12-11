import { useEffect, useRef } from "react";
import { useInlineEditKeyDown } from "../../../shared/ui/useInlineEditKeyDown";

interface SidebarNameInputProps {
  initial?: string;
  placeholder?: string;
  label: string;
  /** 空でない名前で確定したとき。Enter でもフォーカスが外れたときでも1回だけ呼ぶ */
  onCommit: (name: string) => void;
  /** Esc、空のままフォーカスが外れたとき */
  onCancel: () => void;
}

/** サイドバーの行の中の名前の入力。開いたら全選択でフォーカスする */
export default function SidebarNameInput({
  initial = "",
  placeholder,
  label,
  onCommit,
  onCancel,
}: SidebarNameInputProps) {
  const ref = useRef<HTMLInputElement>(null);
  const finished = useRef(false);

  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);

  const finish = () => {
    if (finished.current) return;
    finished.current = true;
    const name = ref.current?.value.trim() ?? "";
    if (name === "") onCancel();
    else onCommit(name);
  };
  const cancel = () => {
    if (finished.current) return;
    finished.current = true;
    onCancel();
  };
  const onKeyDown = useInlineEditKeyDown({
    inputRef: ref,
    active: true,
    onCommit: finish,
    onCancel: cancel,
  });

  return (
    <input
      ref={ref}
      className="rn"
      defaultValue={initial}
      placeholder={placeholder}
      aria-label={label}
      onKeyDown={onKeyDown}
      onBlur={finish}
    />
  );
}
