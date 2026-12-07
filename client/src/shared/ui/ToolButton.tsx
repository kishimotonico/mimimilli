import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "../lib/cn";
import type { IconFC } from "./Icon";
import WithTooltip from "./tooltip/WithTooltip";

interface ToolButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: IconFC;
  /** 点灯。boolean を渡したときだけ aria-pressed を出す */
  active?: boolean;
  /** アドレスバー内の低い高さ */
  compact?: boolean;
  /** ボタンの角に出す、アクセント色の小さな点 */
  dot?: boolean;
  /** ツールチップ。ラベルと同じ文言は渡さない */
  tooltip?: string;
  children: ReactNode;
}

/** トップバー・アドレスバーの道具。アイコン＋短いラベル */
export default function ToolButton({
  icon: Icon,
  active,
  compact = false,
  dot = false,
  tooltip,
  className,
  type = "button",
  children,
  ...rest
}: ToolButtonProps) {
  const button = (
    <button
      type={type}
      aria-pressed={active === undefined ? undefined : active}
      className={cn("mle-tool", active && "is-on", compact && "is-compact", className)}
      {...rest}
    >
      <Icon size={15} />
      {children}
      {dot && <span className="mle-tool__dot" aria-hidden="true" />}
    </button>
  );
  return tooltip === undefined ? button : <WithTooltip content={tooltip}>{button}</WithTooltip>;
}
