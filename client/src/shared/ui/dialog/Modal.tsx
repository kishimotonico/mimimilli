// モーダルの外枠。開閉・Escape・背景クリックは DialogLayer が担い、ここは見た目と構造だけを持つ。
import type { FormEvent, ReactNode } from "react";
import { cn } from "../../lib/cn";
import IconButton from "../IconButton";
import { I } from "../Icon";
import DialogLayer from "./DialogLayer";

const SIZE_CLASS = {
  alert: "w-[360px] gap-2.5 p-[18px_18px_14px]",
  440: "p-0 w-[440px] max-w-[calc(100vw-32px)]",
  480: "p-0 w-[min(480px,calc(100vw-32px))]",
  520: "p-0 w-[min(520px,calc(100vw-32px))]",
  560: "p-0 w-[min(560px,calc(100vw-32px))]",
  620: "p-0 w-[min(620px,calc(100vw-32px))]",
  640: "p-0 w-[min(640px,calc(100vw-32px))]",
  680: "p-0 w-[min(680px,calc(100vw-32px))]",
  720: "p-0 w-[min(720px,calc(100vw-32px))]",
  740: "p-0 w-[min(740px,calc(100vw-32px))]",
  960: "p-0 w-[min(960px,calc(100vw-32px))]",
} as const;

const HEIGHT_CLASS = {
  full: "max-h-[calc(100vh-32px)]",
  short: "max-h-[min(80vh,calc(100vh-32px))]",
  editor: "max-h-[min(760px,calc(100vh-32px))]",
  fixed: "h-[min(720px,calc(100vh-32px))]",
} as const;

export type ModalSize = keyof typeof SIZE_CLASS;

interface ModalProps {
  /** Esc・×・背景クリックの閉じ方はすべてここへ集まる。閉じるかどうかは呼び出し側が決める */
  onClose: () => void;
  size: ModalSize;
  height?: keyof typeof HEIGHT_CLASS;
  /** 見出しを持たないモーダルのアクセシブル名。見出しがあるときは labelledBy を使う。 */
  label?: string;
  labelledBy?: string;
  /** 開いたときにフォーカスする要素。省略時はモーダル自身。 */
  initialFocusEl?: () => HTMLElement | null;
  /** 開いた元が消えているときの戻し先。 */
  fallbackFocus?: () => HTMLElement | null;
  /** 背景クリックで閉じてよいか。保存中などの条件を差し込む。 */
  canBackdropClose?: () => boolean;
  /** 入力を持つポップオーバーをダイアログの中から開くときは false（DialogLayer の trapFocus）。 */
  trapFocus?: boolean;
  /** 指定するとコンテンツ全体を form で包む。 */
  onSubmit?: (event: FormEvent<HTMLFormElement>) => void;
  children: ReactNode;
}

export default function Modal({
  onClose,
  size,
  height = "full",
  label,
  labelledBy,
  initialFocusEl,
  fallbackFocus,
  canBackdropClose,
  trapFocus,
  onSubmit,
  children,
}: ModalProps) {
  return (
    <DialogLayer
      onClose={onClose}
      role={size === "alert" ? "alertdialog" : "dialog"}
      label={label}
      labelledBy={labelledBy}
      initialFocusEl={initialFocusEl}
      fallbackFocus={fallbackFocus}
      canBackdropClose={canBackdropClose}
      trapFocus={trapFocus}
      contentClassName={cn(
        "m-auto flex flex-col overflow-hidden rounded-4 border border-line bg-paper-1 font-jp text-ink-0 shadow-modal",
        HEIGHT_CLASS[height],
        SIZE_CLASS[size],
      )}
    >
      {onSubmit ? (
        <form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">
          {children}
        </form>
      ) : (
        children
      )}
    </DialogLayer>
  );
}

interface ModalHeaderProps {
  title: ReactNode;
  titleId: string;
  /** 見出しの上に出す小さなラベル。 */
  eyebrow?: ReactNode;
  icon?: ReactNode;
  description?: ReactNode;
  onClose?: () => void;
  closeDisabled?: boolean;
}

export function ModalHeader({
  title,
  titleId,
  eyebrow,
  icon,
  description,
  onClose,
  closeDisabled,
}: ModalHeaderProps) {
  return (
    <header className="flex min-h-[52px] shrink-0 items-center gap-2 border-b border-line-soft px-[18px] py-2.5">
      {icon}
      <div className="min-w-0 flex-1">
        {eyebrow}
        <h2 id={titleId} className={cn("font-sans text-[14px] font-bold", eyebrow && "mt-0.5")}>
          {title}
        </h2>
        {description}
      </div>
      {onClose && (
        <IconButton
          icon={I.x}
          label="閉じる"
          size="md"
          tone="muted"
          className="-mr-1.5"
          disabled={closeDisabled}
          onClick={onClose}
        />
      )}
    </header>
  );
}

export function ModalFooter({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <footer
      className={cn(
        "flex shrink-0 items-center justify-end gap-2 border-t border-line-soft px-[18px] py-3",
        className,
      )}
    >
      {children}
    </footer>
  );
}
