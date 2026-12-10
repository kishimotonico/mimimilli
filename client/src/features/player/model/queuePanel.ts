import { atom, useAtomValue, useSetAtom } from "jotai";
import { useCallback } from "react";

export interface QueuePanelState {
  open: boolean;
  /** Q で開いた。開いたら現在の行へフォーカスを移す */
  focusCurrent: boolean;
  /** 開くたびに増やす。閉じる途中で開き直しても、パネルを新しく作る */
  session: number;
}

export const queuePanelAtom = atom<QueuePanelState>({
  open: false,
  focusCurrent: false,
  session: 0,
});

export const queuePanelOpenAtom = atom((get) => get(queuePanelAtom).open);

/** 閉じた見出しの鍵（まとまりの先頭の項目 ID）。タブの中でだけ覚える */
export const queueCollapsedAtom = atom<ReadonlySet<string>>(new Set<string>());

/** ドロワーの幅。play-queue.css の .mle-queue と揃える */
export const QUEUE_DRAWER_WIDTH_PX = 340;

export const QUEUE_ENTRY_SELECTOR = "[data-queue-entry]";
export const QUEUE_PANEL_SELECTOR = "[data-queue-panel]";

/** 今見えている入口のボタン。集中モードのミニ操作が隠れている間などは無い */
function visibleEntry(): HTMLElement | null {
  return (
    [...document.querySelectorAll<HTMLElement>(QUEUE_ENTRY_SELECTOR)].find(
      (element) => !element.closest("[inert]") && element.getClientRects().length > 0,
    ) ?? null
  );
}

/** パネルの中か BODY にあるフォーカスを入口へ戻す。外へ移ったフォーカスは動かさない */
function returnFocusToEntry() {
  const active = document.activeElement;
  const inPanel = active instanceof Element && active.closest(QUEUE_PANEL_SELECTOR) !== null;
  if (!inPanel && active !== document.body) return;
  const entry = visibleEntry();
  if (entry) entry.focus({ preventScroll: true });
  else if (inPanel && active instanceof HTMLElement) active.blur();
}

export interface QueuePanelControls {
  open: boolean;
  toggle: (via: "pointer" | "key") => void;
  /** returnFocus はフォーカスを入口へ戻すか。外側のクリックでは戻さない */
  close: (options?: { returnFocus?: boolean }) => void;
}

export function useQueuePanelControls(): QueuePanelControls {
  const open = useAtomValue(queuePanelOpenAtom);
  const setState = useSetAtom(queuePanelAtom);
  const close = useCallback(
    ({ returnFocus = true }: { returnFocus?: boolean } = {}) => {
      if (returnFocus) returnFocusToEntry();
      setState((current) => (current.open ? { ...current, open: false } : current));
    },
    [setState],
  );
  const toggle = useCallback(
    (via: "pointer" | "key") => {
      if (open) close();
      else
        setState((current) => ({
          open: true,
          focusCurrent: via === "key",
          session: current.session + 1,
        }));
    },
    [open, close, setState],
  );
  return { open, toggle, close };
}
