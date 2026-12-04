import {
  contextMenuReturnTargetOf,
  MENU_CONTENT_SELECTOR,
  POPOVER_CONTENT_SELECTOR,
  popoverReturnTargetOf,
} from "./layerDom";

/**
 * フォーカスを戻す先。メニューの中ならトリガー、ポップオーバーの中なら開く前の要素を返す。
 */
export function resolveFocusReturnTarget(active: EventTarget | Element | null): HTMLElement | null {
  return resolveFocusReturnLater(active)();
}

/**
 * resolveFocusReturnTarget の、戻す時点で解決する版。メニューの項目から開いた層は、開いている間に画面が動く
 * （保存して別のフォルダーが開くなど）ので、右クリックのメニューの戻し先は閉じるときにアプリへ尋ねる。
 */
export function resolveFocusReturnLater(
  active: EventTarget | Element | null,
): () => HTMLElement | null {
  if (!(active instanceof HTMLElement) || active === active.ownerDocument.body) return () => null;
  const menu = active.closest(MENU_CONTENT_SELECTOR);
  const triggerId = menu?.getAttribute("aria-labelledby");
  if (triggerId) {
    const doc = active.ownerDocument;
    return () => contextMenuReturnTargetOf(triggerId) ?? doc.getElementById(triggerId);
  }
  const target = popoverReturnTargetOf(active.closest<HTMLElement>(POPOVER_CONTENT_SELECTOR));
  const element = target ? target.current : active;
  return () => element;
}
