import type { ReactNode } from "react";
import { cn } from "../lib/cn";

// 縦の選択肢。1行が1つの値で、丸を押すとその行が選ばれ、選ばれた丸をもう一度押すと外れる（何も選ばない状態に戻せる）。
// 入力は行の文の中に置く。行の入力にフォーカスが移ると、その行が選ばれる。選ばれていない行の入力は薄くし、値は呼び出し側が保つ。

export interface ChoiceRow {
  id: string;
  selected: boolean;
  /** 丸の aria-label（行の文） */
  label: string;
  /** 行の中身。入力を持たない行は、文を押しても選べる（bodyToggles） */
  children: ReactNode;
  /** 入力を持たない行。文を押すと丸と同じに選ぶ・外す */
  bodyToggles?: boolean;
}

interface ChoiceListProps {
  rows: readonly ChoiceRow[];
  /** 丸（と、入力を持たない行の文）を押した */
  onToggle: (id: string) => void;
  /** 行の中の入力にフォーカスが移った */
  /** 行の中の入力（data-choice-input を付けた要素）にフォーカスが移った */
  onFocusRow?: (id: string) => void;
  "aria-label": string;
}

export default function ChoiceList({
  rows,
  onToggle,
  onFocusRow,
  "aria-label": ariaLabel,
}: ChoiceListProps) {
  return (
    <div className="mll-choice" role="radiogroup" aria-label={ariaLabel}>
      {rows.map((row) => (
        <div
          key={row.id}
          className={cn("mll-choice__row", row.selected && "is-selected")}
          data-choice-row={row.id}
          onFocusCapture={(event) => {
            const target = event.target as HTMLElement;
            // 行の中の入力（data-choice-input の印があるもの）にフォーカスが移ったときだけ。丸や、入力を持たない行の文を押すのは onToggle の役目
            if (target.closest("[data-choice-input]")) onFocusRow?.(row.id);
          }}
        >
          <button
            type="button"
            // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- 選ばれた丸をもう一度押すと外れる（何も選ばない状態に戻せる）。ネイティブの radio は外せない
            role="radio"
            aria-checked={row.selected}
            aria-label={row.label}
            className="mll-choice__radio"
            onClick={() => onToggle(row.id)}
          />
          {row.bodyToggles ? (
            <button
              type="button"
              className="mll-choice__body is-button"
              onClick={() => onToggle(row.id)}
            >
              {row.children}
            </button>
          ) : (
            <div className="mll-choice__body">{row.children}</div>
          )}
        </div>
      ))}
    </div>
  );
}
