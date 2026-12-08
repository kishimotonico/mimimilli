import type { ReactNode } from "react";
import { cn } from "../../lib/cn";
import { I, type IconFC } from "../Icon";

export interface ChipSegment {
  kind: "label" | "op" | "value";
  text: string;
}

export type ChipVariant =
  /** 「種類: 値」。キーワードは頭を省いて虫眼鏡を付ける */
  | "label"
  /** タグを含む。値札の形 */
  | "tag"
  /** 左の演算子のセル（NOT・条件式）と右の部分を1つの角丸にしたもの */
  | "operator";

interface ChipProps {
  variant: ChipVariant;
  /** operator の左のセル。表示だけで押せない */
  cell?: string;
  /** label の頭の虫眼鏡など。ほかの条件にアイコンは付けない */
  icon?: IconFC;
  maxWidth?: "default" | "expression" | "none";
  className?: string;
  /** 保存と違うチップ。× の左に `--acc` の点を出す */
  modified?: boolean;
  /** ポップオーバーが開いている間（枠を `--acc` にする）。開く側が付ける */
  open?: boolean;
  /** 本文を押すポップオーバーのトリガーにする。id はポップオーバーの結びに使う */
  trigger?: {
    id: string;
    label: string;
    onClick: () => void;
    caret?: boolean;
    /** 開いているポップオーバーの中身の id */
    controls?: string;
  };
  onRemove: () => void;
  removeLabel: string;
  children: ReactNode;
}

function ChipRemove({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      className="mll-chip__x"
      aria-label={label}
      // 押してもフォーカスを奪わない（開いているポップオーバーの入力が、閉じる前に確定されないように）
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      <I.x size={10} />
    </button>
  );
}

/** チップの文言の部分を描く。label は頭（ラベル）を値と分け、省略は値だけに掛ける。条件式は全体を1つの値として描く */
export function ChipSegments({
  segments,
  head,
}: {
  segments: readonly ChipSegment[];
  /** true なら先頭のラベルを頭として分ける */
  head: boolean;
}) {
  const first = segments[0];
  const splitHead = head && first?.kind === "label";
  const rest = splitHead ? segments.slice(1) : segments;
  return (
    <>
      {splitHead && <span className="mll-chip__head">{first.text}</span>}
      <span className="mll-chip__value">
        {rest.map((segment, index) =>
          segment.kind === "value" ? (
            <span key={index}>
              {index === 0 && splitHead ? segment.text.trimStart() : segment.text}
            </span>
          ) : (
            <span key={index} className="mll-chip__dim">
              {segment.text}
            </span>
          ),
        )}
      </span>
    </>
  );
}

export default function Chip({
  variant,
  cell,
  icon: Icon,
  maxWidth = "default",
  className,
  modified = false,
  open = false,
  trigger,
  onRemove,
  removeLabel,
  children,
}: ChipProps) {
  const tail = (
    <>
      {modified && <i className="mll-chip__dot" aria-hidden="true" />}
      <ChipRemove label={removeLabel} onClick={onRemove} />
    </>
  );
  const main = trigger ? (
    <button
      type="button"
      id={trigger.id}
      className="mll-chip__main mll-chip__trigger"
      aria-label={trigger.label}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-controls={open ? trigger.controls : undefined}
      onClick={trigger.onClick}
    >
      {children}
      {trigger.caret && (
        <span className="mll-chip__caret" aria-hidden="true">
          ▾
        </span>
      )}
    </button>
  ) : (
    <span className="mll-chip__main">{children}</span>
  );
  return (
    <span
      className={cn("mll-chip", `mll-chip--${variant}`, open && "is-open", className)}
      data-max-width={maxWidth}
    >
      {variant === "operator" ? (
        <>
          <span className="mll-chip__cell">{cell}</span>
          <span className="mll-chip__right">
            {main}
            {tail}
          </span>
        </>
      ) : (
        <>
          {Icon && <Icon size={14} className="mll-chip__icon" />}
          {main}
          {tail}
        </>
      )}
    </span>
  );
}
