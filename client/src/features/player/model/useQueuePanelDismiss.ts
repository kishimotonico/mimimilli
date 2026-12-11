import { trackDismissableElement } from "@zag-js/dismissable";
import { useEffect, type RefObject } from "react";
import { useLatest } from "../../../shared/lib/useLatest";
import { hasDialogLayer, openLayers } from "../../../shared/ui/layer/layerDom";
import {
  QUEUE_ENTRY_SELECTOR,
  QUEUE_KEEP_OPEN_ATTRIBUTE,
  QUEUE_PANEL_SELECTOR,
} from "./queuePanel";

/** 押しても閉じない場所。パネル・入口・名乗り出た場所（プレイヤーなど）・ダイアログ・トースト */
const KEEP_OPEN_SELECTOR = [
  QUEUE_PANEL_SELECTOR,
  QUEUE_ENTRY_SELECTOR,
  `[${QUEUE_KEEP_OPEN_ATTRIBUTE}]`,
  '[data-scope="dialog"]',
  '[data-scope="toast"]',
].join(", ");

const FOCUS_SURFACE_SELECTOR = ".mle-focus";
/** 集中モードの面の中でも、押した先の操作をそのまま通すもの */
const CONTROL_SELECTOR = "button, a, input, [role='slider'], [data-scope='slider']";

function isOutside(target: EventTarget | null): target is Element {
  return target instanceof Element && target.isConnected && !target.closest(KEEP_OPEN_SELECTOR);
}

/**
 * 外側のクリックと Esc でパネルを閉じる。Esc は Ark UI と同じ dismissable layer のスタックに
 * 層として入り、最前面のときだけ受ける（メニュー → パネルの順）。受けた Esc は preventDefault するので、
 * スタックの外にある集中モードは反応しない。
 * 層が開いている間のクリックは層だけを閉じる。集中モードの面そのもののクリックは再生の切り替えに渡さない
 * （ボタンなどの操作は閉じたうえで通す）
 */
export function useQueuePanelDismiss(
  panelRef: RefObject<HTMLElement | null>,
  active: boolean,
  close: (options?: { returnFocus?: boolean }) => void,
) {
  const closeRef = useLatest(close);

  useEffect(() => {
    const panel = panelRef.current;
    if (!active || !panel) return;
    let pressedOutside = false;
    const untrack = trackDismissableElement(panel, {
      type: "drawer",
      onDismiss: () => closeRef.current(),
      onEscapeKeyDown: (event) => {
        if (event.defaultPrevented || event.repeat || hasDialogLayer()) event.preventDefault();
      },
      onPointerDownOutside: (event) => event.preventDefault(),
      onFocusOutside: (event) => event.preventDefault(),
    });
    const onPointerDown = (event: PointerEvent) => {
      pressedOutside = openLayers().length === 0 && isOutside(event.target);
    };
    const onClick = (event: MouseEvent) => {
      const outside = pressedOutside && isOutside(event.target);
      pressedOutside = false;
      if (!outside) return;
      const target = event.target as Element;
      if (target.closest(FOCUS_SURFACE_SELECTOR) && !target.closest(CONTROL_SELECTOR)) {
        event.stopPropagation();
      }
      closeRef.current({ returnFocus: false });
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("click", onClick, true);
    return () => {
      untrack?.();
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("click", onClick, true);
    };
  }, [panelRef, active, closeRef]);
}
