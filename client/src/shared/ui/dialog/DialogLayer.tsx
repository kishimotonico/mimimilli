import { useContext, useLayoutEffect, useRef, type ReactNode } from "react";
import { Dialog, useDialog } from "@ark-ui/react/dialog";
import { Portal } from "@ark-ui/react/portal";
import { motion, PresenceContext, useIsPresent } from "motion/react";
import { cn } from "../../lib/cn";
import { resolveFocusReturnTarget } from "../layer/focusReturnTarget";
import { isComposingKey } from "../layer/keys";
import { OPEN_LAYER_SELECTOR } from "../layer/layerDom";
import { getToastElement } from "../Toast";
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
  motionKind?: "dialog" | "lightbox";
  contentClassName?: string;
  children: ReactNode;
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
  const openerRef = useRef<HTMLElement | null>(null);
  const lastFocusRef = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    const active = document.activeElement;
    if (contentRef.current?.contains(active)) return;
    openerRef.current = resolveFocusReturnTarget(active);
  }, []);

  const resolveReturnTarget = () => {
    const usable = (el: HTMLElement | null | undefined) =>
      el?.isConnected && !el.closest("[inert]") ? el : null;
    return usable(openerRef.current) ?? usable(fallbackFocus?.());
  };

  const closing = useRef(false);
  useLayoutEffect(() => {
    if (isPresent) {
      closing.current = false;
      return;
    }
    if (closing.current) return;
    closing.current = true;
    const active = document.activeElement;
    const lost =
      !(active instanceof HTMLElement) ||
      active === document.body ||
      !active.isConnected ||
      contentRef.current?.contains(active) ||
      active.closest("[inert]");
    if (lost) resolveReturnTarget()?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 退出の開始でだけ動かす
  }, [isPresent]);

  const keepFocus = () => {
    const last = lastFocusRef.current;
    if (document.activeElement === document.body && last?.isConnected) {
      last.focus({ preventScroll: true });
    }
  };

  const dialog = useDialog({
    open: isPresent,
    role,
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
      const toast = getToastElement();
      const target = event.detail.target;
      if (toast && target instanceof Node && toast.contains(target)) event.preventDefault();
      else if (document.querySelector(OPEN_LAYER_SELECTOR)) event.preventDefault();
      else if (role === "alertdialog" || (canBackdropClose && !canBackdropClose())) {
        event.preventDefault();
        keepFocus();
      }
    },
  });

  return (
    <Dialog.RootProvider value={dialog} present>
      <Portal>
        <Dialog.Backdrop asChild>
          <motion.div
            {...fade()}
            className={cn(
              "fixed inset-0 z-40 bg-[var(--scrim)]",
              !isPresent && "pointer-events-none",
            )}
          />
        </Dialog.Backdrop>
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
                lastFocusRef.current = event.target instanceof HTMLElement ? event.target : null;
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
