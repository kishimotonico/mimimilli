import { useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Dialog, useDialog } from "@ark-ui/react/dialog";
import { Portal } from "@ark-ui/react/portal";
import { motion, PresenceContext, useIsPresent } from "motion/react";
import { cn } from "../../lib/cn";
import { resolveFocusReturnLater } from "../layer/focusReturnTarget";
import { isComposingKey } from "../layer/keys";
import { closeOpenLayers } from "../layer/closeOpenLayers";
import { DIALOG_CONTENT_SELECTOR, openLayers } from "../layer/layerDom";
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

/** ダイアログの content → 閉じたときの戻し先。ダイアログからダイアログへ移るとき、あとのダイアログが元のダイアログの戻し先を引き継ぐために引く */
const RETURN_TARGETS = new WeakMap<HTMLElement, () => HTMLElement | null>();

function focusable(el: HTMLElement | null | undefined): HTMLElement | null {
  return el?.isConnected && !el.matches(":disabled") && !el.closest("[inert]") ? el : null;
}

/**
 * Ark UI の Dialog の共通層。寿命は呼び出し側の AnimatePresence で決め、退出の開始（useIsPresent）で
 * Ark の open を閉じる。入れ子のダイアログは親の children の中に、自分の AnimatePresence で描く。
 * 開くとき、背後に開いている層（メニュー・ポップオーバー・コンボボックス・セレクト）があれば、先にすべて閉じてから描く
 * （層の外を押した操作の処理が、開いたばかりのダイアログを手前の層として一緒に閉じてしまうため。閉じたあとのフォーカスは引き金へ戻り、ダイアログを閉じるとそこへ戻る）
 */
export default function DialogLayer(props: DialogLayerProps) {
  const presence = useContext(PresenceContext);
  if (import.meta.env.DEV && !presence) {
    throw new Error("ダイアログは呼び出し側の AnimatePresence の直下に置く");
  }
  const [ready, setReady] = useState(() => openLayers().length === 0);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    if (ready) return;
    let cancelled = false;
    closeOpenLayers().then(
      () => {
        if (!cancelled) setReady(true);
      },
      (reason: unknown) => {
        if (!cancelled) setError(reason);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [ready]);
  // 背後の層を閉じきれなかった失敗は、エラー境界へ上げる
  if (error !== null) throw error;
  return ready ? <DialogLayerContent {...props} /> : null;
}

function DialogLayerContent({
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
  const isPresent = useIsPresent();
  const { dialogScale, lightboxScale, fade } = useMotionVariants();
  const contentRef = useRef<HTMLDivElement | null>(null);
  const openerRef = useRef<() => HTMLElement | null>(() => null);
  const lastFocusRef = useRef<HTMLElement | null>(null);
  const openerRecordedRef = useRef(false);
  /** 別のダイアログの中から開いたとき、その開いた元（そのダイアログの戻し先）。開いた元の要素が消えたあと（ダイアログからダイアログへ移った）の戻し先 */
  const inheritedRef = useRef<(() => HTMLElement | null) | null>(null);

  useLayoutEffect(() => {
    if (openerRecordedRef.current) return;
    openerRecordedRef.current = true;
    openerRef.current = resolveFocusReturnLater(document.activeElement);
    const parent = document.activeElement?.closest<HTMLElement>(DIALOG_CONTENT_SELECTOR);
    inheritedRef.current = parent ? (RETURN_TARGETS.get(parent) ?? null) : null;
  }, []);

  const resolveReturnTarget = () =>
    focusable(openerRef.current()) ??
    focusable(inheritedRef.current?.()) ??
    focusable(fallbackFocus?.());
  const resolveReturnTargetRef = useRef(resolveReturnTarget);
  resolveReturnTargetRef.current = resolveReturnTarget;
  useLayoutEffect(() => {
    const content = contentRef.current;
    if (!content) return;
    RETURN_TARGETS.set(content, () => resolveReturnTargetRef.current());
  }, []);

  const keepFocus = () => {
    if (document.activeElement !== document.body) return;
    focusable(lastFocusRef.current)?.focus({ preventScroll: true });
    if (document.activeElement === document.body)
      contentRef.current?.focus({ preventScroll: true });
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
      if (openLayers().length > 0) {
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
