import type { RefObject } from "react";

export const POPOVER_CONTENT_SELECTOR = '[data-scope="popover"][data-part="content"]';
export const MENU_CONTENT_SELECTOR = '[data-scope="menu"][data-part="content"]';
export const MENU_TRIGGER_SELECTOR = '[data-scope="menu"][data-part="trigger"]';

/** インラインのパネルなど、中で開く層のポータル先になる要素に付ける属性 */
export const LAYER_HOST_PROPS = { "data-layer-host": "" } as const;
export const LAYER_HOST_SELECTOR = "[data-layer-host]";

export const COMBOBOX_CONTENT_SELECTOR = '[data-scope="combobox"][data-part="content"]';

export const SELECT_CONTENT_SELECTOR = '[data-scope="select"][data-part="content"]';

export const DIALOG_CONTENT_SELECTOR = '[data-scope="dialog"][data-part="content"]';

/** メニュー・ポップオーバーの中身（開いている・退出中を問わない） */
export const LAYER_CONTENT_SELECTOR = `${MENU_CONTENT_SELECTOR}, ${POPOVER_CONTENT_SELECTOR}`;

export const OPEN_LAYER_SELECTOR = `${MENU_CONTENT_SELECTOR}:not([inert]), ${POPOVER_CONTENT_SELECTOR}:not([inert]), ${COMBOBOX_CONTENT_SELECTOR}:not([inert]), ${SELECT_CONTENT_SELECTOR}:not([inert])`;

/**
 * ページにダイアログの content があるか（退出中を含む。data-state は見ない）。
 * LAYER_CONTENT_SELECTOR は「キーの target が層の中か」の包含の判定で、これはフォーカスの位置に関係なく背後のキー処理を止める存在の判定。
 */
export function hasDialogLayer(): boolean {
  return document.querySelector(DIALOG_CONTENT_SELECTOR) !== null;
}

/** メニューの中身（ポータルされた先を含む）の中の要素か */
export function isInsideMenuContent(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(MENU_CONTENT_SELECTOR) !== null;
}

/** content の id から、その層を開くトリガー（aria-controls）を探す */
export function findLayerTrigger(contentId: string): Element | null {
  return document.querySelector(`[aria-controls="${CSS.escape(contentId)}"]`);
}

/** 所属するポップオーバー・インラインのパネルの内側へポータルする。インラインのパネルは data-layer-host で示す */
export function layerContainer(anchor: Element | null): HTMLElement | null {
  return (
    anchor?.closest<HTMLElement>(`${POPOVER_CONTENT_SELECTOR}, ${LAYER_HOST_SELECTOR}`) ?? null
  );
}

const contextMenuReturnTargets = new Map<string, () => HTMLElement | null>();

/** 右クリックのメニューごとに、閉じたときにフォーカスを戻す先をアプリが決める。キーは右クリックのトリガーの id と、中身の aria-labelledby が指す id（開閉の時機で変わるので両方に登録する） */
export function registerContextMenuReturnTarget(
  ids: readonly string[],
  resolve: () => HTMLElement | null,
): () => void {
  for (const id of ids) contextMenuReturnTargets.set(id, resolve);
  return () => {
    for (const id of ids) {
      if (contextMenuReturnTargets.get(id) === resolve) contextMenuReturnTargets.delete(id);
    }
  };
}

export function contextMenuReturnTargetOf(labelledById: string): HTMLElement | null {
  return contextMenuReturnTargets.get(labelledById)?.() ?? null;
}

const popoverReturnTargets = new WeakMap<HTMLElement, RefObject<HTMLElement | null>>();

/** ポップオーバーの content ごとに、閉じたときにフォーカスを戻す先（開く前の要素）を結び付ける */
export function registerPopoverReturnTarget(
  content: HTMLElement,
  target: RefObject<HTMLElement | null>,
) {
  popoverReturnTargets.set(content, target);
}

export function popoverReturnTargetOf(
  content: HTMLElement | null,
): RefObject<HTMLElement | null> | undefined {
  return content ? popoverReturnTargets.get(content) : undefined;
}
