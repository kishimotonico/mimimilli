import { useCallback, useEffect, useId, useMemo, useRef } from "react";
import type { ToastVariant } from "./Toast";
import { toaster } from "./toaster";

/** 通常通知の既定表示寿命。action付きは操作の検討時間を確保するため長めにする */
export const TOAST_AUTO_DISMISS_MS = 5000;
export const TOAST_ACTION_AUTO_DISMISS_MS = 10000;

export interface ToastRequest {
  message: string;
  /** error は自動消滅せず手動クローズのみ */
  variant: ToastVariant;
  actionLabel?: string;
  /** 押すとトーストは閉じる */
  onAction?: () => void;
  /** 寿命・閉じるボタン・Esc で閉じたときに呼ぶ。action・`dismiss`・再発行による取り下げでは呼ばない */
  onDismiss?: () => void;
  /** 既定(true)では発行元のアンマウント時にこの要求を取り下げる。操作の結果を伝えるだけの
   *  通知（発行元が直後に画面遷移で消えても表示を続けたいもの）はfalseを渡す */
  dismissOnUnmount?: boolean;
}

export interface UseToastResult {
  show: (request: ToastRequest) => void;
  error: (message: string) => void;
  dismiss: () => void;
}

function lifetimeMs(request: ToastRequest, hasAction: boolean): number {
  if (request.variant === "error") return Number.POSITIVE_INFINITY;
  return hasAction ? TOAST_ACTION_AUTO_DISMISS_MS : TOAST_AUTO_DISMISS_MS;
}

/** Ark UI の toaster は購読側で flushSync するため、React の描画・commit（effect とその後始末を含む）の中では呼べない。操作は順序を保ったまま、現在の処理が終わってから行う */
function afterMicrotask(operation: () => void) {
  queueMicrotask(operation);
}

type Slot = "notice" | "error";

interface SlotState {
  issued: number;
  dismissOnUnmount: boolean;
}

/**
 * トーストを出す口。発行元（フックの呼び出し）ごとに、通常の通知とエラーの2つの固定 id を持つ。
 * 同じ id への再発行は前のトーストを取り下げて出し直す（寿命も取り直す）。エラーは通常の通知と
 * 別の id なので、同じ発行元が出した「元に戻す」をエラーが置き換えない。表示位置・積み方・寿命は
 * `GlobalToast` と Ark UI の Toast に任せ、呼び出し側は「何を出したいか」だけを渡す。
 *
 * 既定ではアンマウント時に自分のトーストを取り下げる（`dismissOnUnmount`未指定=true）。
 * 「操作の結果を伝えるだけの通知」は発行元が直後に画面遷移で消えても表示を続けたいので、
 * `show({ ..., dismissOnUnmount: false })` で明示的にオプトアウトする。
 */
export function useToast(): UseToastResult {
  const baseId = useId();
  const ids = useMemo<Record<Slot, string>>(
    () => ({ notice: baseId, error: `${baseId}:error` }),
    [baseId],
  );
  const slotsRef = useRef<Record<Slot, SlotState>>({
    notice: { issued: 0, dismissOnUnmount: true },
    error: { issued: 0, dismissOnUnmount: true },
  });

  const show = useCallback(
    (request: ToastRequest) => {
      const slot: Slot = request.variant === "error" ? "error" : "notice";
      const id = ids[slot];
      const state = slotsRef.current[slot];
      state.issued += 1;
      const issued = state.issued;
      state.dismissOnUnmount = request.dismissOnUnmount ?? true;
      const hasAction = Boolean(request.actionLabel && request.onAction);
      let acted = false;
      afterMicrotask(() => {
        // 閉じ中の id への create は Ark UI が黙って捨てるため、表示中・閉じ中どちらも先に取り除く
        if (toaster.isVisible(id)) toaster.remove(id);
        toaster.create({
          id,
          title: request.message,
          type: request.variant,
          duration: lifetimeMs(request, hasAction),
          action: hasAction
            ? {
                label: request.actionLabel!,
                onClick: () => {
                  acted = true;
                  request.onAction!();
                },
              }
            : undefined,
          onStatusChange: ({ status, src }) => {
            if (status !== "dismissing" || src === "programmatic" || acted) return;
            if (state.issued === issued) request.onDismiss?.();
          },
        });
      });
    },
    [ids],
  );

  const error = useCallback((message: string) => show({ message, variant: "error" }), [show]);

  const dismiss = useCallback(() => {
    afterMicrotask(() => {
      toaster.dismiss(ids.notice);
      toaster.dismiss(ids.error);
    });
  }, [ids]);

  useEffect(
    () => () => {
      for (const slot of ["notice", "error"] as const) {
        if (slotsRef.current[slot].dismissOnUnmount) {
          afterMicrotask(() => toaster.dismiss(ids[slot]));
        }
      }
    },
    [ids],
  );

  return useMemo(() => ({ show, error, dismiss }), [show, error, dismiss]);
}
