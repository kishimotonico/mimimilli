import { toaster } from "../../src/shared/ui/toaster";

export interface ToastSnapshot {
  message: string;
  variant: string | undefined;
  actionLabel: string | undefined;
  onAction: (() => void) | undefined;
}

/** 表示中（閉じ中を除く）のトーストを、発行したときの形で返す。ホストを描画していなくても読める */
export function toastRequests(): ToastSnapshot[] {
  return toaster
    .getVisibleToasts()
    .filter((toast) => !("message" in toast && toast.message === "DISMISS"))
    .map((toast) => ({
      message: String(toast.title),
      variant: toast.type,
      actionLabel: toast.action?.label,
      onAction: toast.action?.onClick,
    }));
}
