import type { ReactNode } from "react";

/** フォームの行の枠: 見出し・操作・右端の ×。3つの列の幅は固定で、どの行も同じ列から始まる（QueryForm と、保存・編集のダイアログの名前・グループ分け・ソートが共有する） */
export default function FormRow({
  label,
  children,
  clear,
}: {
  label: string;
  children: ReactNode;
  clear?: ReactNode;
}) {
  return (
    <div className="mll-qf__row">
      <span className="mll-qf__k">{label}</span>
      <div className="mll-qf__v">{children}</div>
      <div className="mll-qf__x">{clear}</div>
    </div>
  );
}
