import { useContext, useLayoutEffect, useRef, type ReactNode } from "react";
import { Dialog, useDialog } from "@ark-ui/react/dialog";
import { Portal } from "@ark-ui/react/portal";
import { motion, PresenceContext, useIsPresent } from "motion/react";
import { cn } from "../../lib/cn";
import { resolveFocusReturnLater } from "../layer/focusReturnTarget";
import { isComposingKey } from "../layer/keys";
import { OPEN_LAYER_SELECTOR } from "../layer/layerDom";
import { useMotionVariants } from "../useMotionVariants";

export interface DialogLayerProps {
  /** Esc・×・backdrop・キャンセルの閉じ方をすべてここへ集める。閉じるかどうかは呼び出し側が決める */
  onClose: () => void;
  /** 確認は alertdialog（backdrop では閉じない） */
  role?: "dialog" | "alertdialog";
  label?: string;
  labelledBy?: string;
  /** 開いたときにフォーカスする要素。省略時、または null のときは content 自身 */
  initialFocusEl?: () => HTMLElement | null;
  /** 開いた元が消えているときの戻し先 */
  fallbackFocus?: () => HTMLElement | null;
  /** backdrop で閉じてよいか。保存中などの条件を差し込む */
  canBackdropClose?: () => boolean;
  /**
   * フォーカスをダイアログの中に閉じ込めるか。ダイアログの中から開く、入力を持つポップオーバー（ダイアログの外へ portal される）を使うときは、
   * 閉じ込めるとポップオーバーの入力にフォーカスできない。その場合だけ false にする
   */
  trapFocus?: boolean;
  motionKind?: "dialog" | "lightbox";
  contentClassName?: string;
  children: ReactNode;
}

function focusable(el: HTMLElement | null | undefined): HTMLElement | null {
  return el?.isConnected && !el.matches(":disabled") && !el.closest("[inert]") ? el : null;
}

/**
 * Ark UI の Dialog の共通層。寿命は呼び出し側の AnimatePresence で決め、退出の開始（useIsPresent）で
 * Ark の open を閉じる。入れ子のダイアログは親の children の中に、自分の AnimatePresence で描く。
 */
export default function DialogLayer({
  onClose,
  role = "dialog",
  label,
  labelledBy,
  initialFocusEl,
  fallbackFocus,
  canBackdropClose,
  trapFocus = true,
  motionKind = "dialog",
  contentClassName,
  children,
}: DialogLayerProps) {
  const presence = useContext(PresenceContext);
  if (import.meta.env.DEV && !presence) {
    throw new Error("ダイアログは呼び出し側の AnimatePresence の直下に置く");
  }
  const isPresent = useIsPresent();
  const { dialogScale, lightboxScale, fade } = useMotionVariants();
  const contentRef = useRef<HTMLDivElement | null>(null);
  const openerRef = useRef<() => HTMLElement | null>(() => null);
  const lastFocusRef = useRef<HTMLElement | null>(null);
  const openerRecordedRef = useRef(false);

  useLayoutEffect(() => {
    if (openerRecordedRef.current) return;
    openerRecordedRef.current = true;
    openerRef.current = resolveFocusReturnLater(document.activeElement);
  }, []);

  const resolveReturnTarget = () => focusable(openerRef.current()) ?? focusable(fallbackFocus?.());

  const keepFocus = () => {
    if (document.activeElement !== document.body) return;
    focusable(lastFocusRef.current)?.focus({ preventScroll: true });
    if (document.activeElement === document.body)
      contentRef.current?.focus({ preventScroll: true });
  };

  const dialog = useDialog({
    open: isPresent,
    role,
    trapFocus,
    onOpenChange: (details) => {
      if (!details.open) onClose();
    },
    initialFocusEl: () => {
      const target = initialFocusEl?.();
      return target && !target.matches(":disabled") ? target : contentRef.current;
    },
    finalFocusEl: resolveReturnTarget,
    onEscapeKeyDown: (event) => {
      if (isComposingKey(event)) event.preventDefault();
    },
    onInteractOutside: (event) => {
      if (document.querySelector(OPEN_LAYER_SELECTOR)) {
        event.preventDefault();
        keepFocus();
      } else if (role === "alertdialog" || (canBackdropClose && !canBackdropClose())) {
        event.preventDefault();
        keepFocus();
      }
    },
  });

  return (
    <Dialog.RootProvider value={dialog} present>
      <Portal>
        <motion.div
          {...fade()}
          className={cn(
            "fixed inset-0 z-40 bg-[var(--scrim)]",
            !isPresent && "pointer-events-none",
          )}
        />
        <Dialog.Positioner
          className={cn(
            "fixed inset-0 z-40 flex items-center justify-center",
            !isPresent && "pointer-events-none",
          )}
        >
          <Dialog.Content asChild ref={contentRef}>
            <motion.div
              {...(motionKind === "lightbox" ? lightboxScale() : dialogScale())}
              aria-label={label}
              aria-labelledby={labelledBy}
              onFocusCapture={(event) => {
                const target = event.target;
                if (target instanceof HTMLElement && contentRef.current?.contains(target)) {
                  lastFocusRef.current = target;
                }
              }}
              inert={!isPresent}
              className={cn("outline-none", contentClassName)}
            >
              <PresenceContext.Provider value={null}>{children}</PresenceContext.Provider>
            </motion.div>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.RootProvider>
  );
}
