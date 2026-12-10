import { useEffect } from "react";
import { SHORTCUTS } from "../../../shared/lib/shortcuts";
import { useLatest } from "../../../shared/lib/useLatest";
import { hasDialogLayer, openLayers } from "../../../shared/ui/layer/layerDom";
import { QUEUE_ENTRY_SELECTOR, QUEUE_PANEL_SELECTOR } from "./queuePanel";

/** 押しても閉じない場所。パネル・入口・プレイヤー・ダイアログ・トースト */
const KEEP_OPEN_SELECTOR = [
  QUEUE_PANEL_SELECTOR,
  QUEUE_ENTRY_SELECTOR,
  ".mle-bar1",
  ".mle-popup",
  ".mle-focus__minicontrols",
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
 * 外側のクリックと Esc でパネルを閉じる。Esc はメニューなどの層が受けたものには反応せず、
 * document の bubble 段で受けて、window で受ける集中モードより先に閉じる。
 * 層が開いている間のクリックは層だけを閉じる。集中モードの面そのもののクリックは再生の切り替えに渡さない
 * （ボタンなどの操作は閉じたうえで通す）
 */
export function useQueuePanelDismiss(
  active: boolean,
  close: (options?: { returnFocus?: boolean }) => void,
) {
  const closeRef = useLatest(close);

  useEffect(() => {
    if (!active) return;
    let pressedOutside = false;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!SHORTCUTS.exitFocusMode.matches(event)) return;
      if (event.defaultPrevented || event.isComposing || event.repeat || hasDialogLayer()) return;
      event.preventDefault();
      closeRef.current();
    };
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
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("click", onClick, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("click", onClick, true);
    };
  }, [active, closeRef]);
}
