import { Portal } from "@ark-ui/react/portal";
import { Toast, Toaster } from "@ark-ui/react/toast";
import { cn } from "../lib/cn";
import Button from "./Button";
import { I, type IconFC } from "./Icon";
import IconButton from "./IconButton";
import { toaster } from "./toaster";

export type ToastVariant = "info" | "success" | "warning" | "error";

const VARIANT_ICON: Record<ToastVariant, IconFC> = {
  info: I.info,
  success: I.check,
  warning: I.err,
  error: I.err,
};

// 暗い地の上で読める色（トークンはトースト専用）。error だけ左に --state-danger の縁も付ける
const VARIANT_COLOR: Record<ToastVariant, string> = {
  info: "currentColor",
  success: "var(--toast-success)",
  warning: "var(--toast-warning)",
  error: "var(--toast-danger)",
};

function toVariant(type: string | undefined): ToastVariant {
  return type === "success" || type === "warning" || type === "error" ? type : "info";
}

interface ToastHostProps {
  /** 画面下の再生バーの上に出す */
  aboveDock?: boolean;
}

/**
 * トーストの描画。積み方・出入り・寿命・hover と focus の一時停止は Ark UI の Toast が持つ。
 * body へポータルする group が最前面（Ark UI が最大の z-index を付ける）に出て、押せるのは各トースト本体だけ。
 * ダイアログ表示中も押せるのは、zag が group をダイアログの外側判定から外す（branch 登録）ため。
 */
export default function ToastHost({ aboveDock = false }: ToastHostProps) {
  return (
    <Portal>
      <Toaster
        toaster={toaster}
        label="通知"
        style={{
          bottom: aboveDock ? "calc(var(--dock-height) + 12px)" : "20px",
        }}
      >
        {(item) => {
          const variant = toVariant(item.type);
          const VariantIcon = VARIANT_ICON[variant];
          return (
            <Toast.Root
              key={item.id}
              className={cn(
                "flex items-center gap-3 rounded-[8px] bg-ink-0 px-[14px] py-2 text-paper-1 outline-none",
                "shadow-[0_10px_24px_-10px_color-mix(in_oklch,var(--shadow-ink)_16%,transparent)]",
                "z-[var(--z-index)] h-[var(--height)] opacity-[var(--opacity)] [translate:var(--x)_var(--y)]",
                "transition-[translate,opacity,height] duration-[var(--remove-delay)] ease-out motion-reduce:transition-none",
                variant === "error" && "border-l-[3px] border-l-[var(--state-danger)]",
              )}
            >
              <VariantIcon size={14} style={{ color: VARIANT_COLOR[variant] }} />
              <Toast.Title className="font-jp text-[11.5px] leading-[1.5]">
                {item.title}
              </Toast.Title>
              {item.action && (
                <Toast.ActionTrigger asChild>
                  <Button
                    variant="quiet"
                    className="h-auto px-1 py-0.5 text-[11.5px] font-semibold text-[var(--r-mustard)] hover:bg-paper-1/15 hover:text-[var(--r-mustard)]"
                  >
                    {item.action.label}
                  </Button>
                </Toast.ActionTrigger>
              )}
              <Toast.CloseTrigger asChild aria-label="閉じる">
                <IconButton
                  icon={I.x}
                  label="閉じる"
                  tooltip={null}
                  size="xs"
                  variant="bare"
                  className="text-paper-1/70 hover:bg-paper-1/15 hover:text-paper-1"
                />
              </Toast.CloseTrigger>
            </Toast.Root>
          );
        }}
      </Toaster>
    </Portal>
  );
}
