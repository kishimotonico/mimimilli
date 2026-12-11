import type { RefObject } from "react";

export const POPOVER_CONTENT_SELECTOR = '[data-scope="popover"][data-part="content"]';
export const MENU_CONTENT_SELECTOR = '[data-scope="menu"][data-part="content"]';
export const MENU_TRIGGER_SELECTOR = '[data-scope="menu"][data-part="trigger"]';

export const COMBOBOX_CONTENT_SELECTOR = '[data-scope="combobox"][data-part="content"]';

export const SELECT_CONTENT_SELECTOR = '[data-scope="select"][data-part="content"]';

export const DATE_PICKER_CONTENT_SELECTOR = '[data-scope="date-picker"][data-part="content"]';

export const DIALOG_CONTENT_SELECTOR = '[data-scope="dialog"][data-part="content"]';

/** ページ全体に重なり、押しても下の層を外側のクリックとして閉じさせないもの（ダイアログ・トースト） */
export const OVERLAY_SELECTOR = '[data-scope="dialog"], [data-scope="toast"]';

/** メニュー・ポップオーバーの中身（開いている・退出中を問わない） */
export const LAYER_CONTENT_SELECTOR = `${MENU_CONTENT_SELECTOR}, ${POPOVER_CONTENT_SELECTOR}`;

const LAYER_CONTENT_SELECTORS = [
  MENU_CONTENT_SELECTOR,
  POPOVER_CONTENT_SELECTOR,
  COMBOBOX_CONTENT_SELECTOR,
  SELECT_CONTENT_SELECTOR,
  DATE_PICKER_CONTENT_SELECTOR,
].join(", ");

/**
 * 開いている層（メニュー・ポップオーバー・コンボボックス・セレクト・日付のカレンダー）の中身。DOM の順（入れ子の外側が先）。
 * content の `data-state="open"`（zag は閉じた瞬間に "closed" にする）で見て、退出の間に DOM に残るものや、閉じる層の中にあって自分には inert が付かないもの（祖先に inert がある）は除く
 */
export function openLayers(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>(LAYER_CONTENT_SELECTORS)].filter(
    (element) => element.getAttribute("data-state") === "open" && !element.closest("[inert]"),
  );
}

/**
 * ページにダイアログの content があるか（退出中を含む。data-state は見ない）。
 * LAYER_CONTENT_SELECTOR は「キーの target が層の中か」の包含の判定で、これはフォーカスの位置に関係なく背後のキー処理を止める存在の判定。
 */
export function hasDialogLayer(): boolean {
  return document.querySelector(DIALOG_CONTENT_SELECTOR) !== null;
}

const dismissClicks = new WeakSet<Event>();

/**
 * 外側のクリックで層を閉じたことを、そのクリックに印として残す。document の capture 段で呼ぶ。
 * 今これを付けるのはキューのパネル（useQueuePanelDismiss）だけで、Ark UI のメニュー・ポップオーバーは
 * zag が pointerdown で閉じるので印が付かない。ほかの層へ広げるときは、pointerdown で閉じたことを
 * 同じポインタの次の click へ引き継ぐ仕組みを足す
 */
export function markDismissClick(event: Event) {
  dismissClicks.add(event);
}

/**
 * 層を閉じるのに使われたクリックか。面そのものを押したときの動作（集中モードの再生の切り替えなど）は、
 * これが真なら動かさない。ボタンなどの操作は見ずにそのまま動く。印は document の capture 段で付くので、
 * 読むのは click の、それより後の段（React のハンドラなど）に限る
 */
export function isDismissClick(event: Event): boolean {
  return dismissClicks.has(event);
}

/** メニューの中身（ポータルされた先を含む）の中の要素か */
export function isInsideMenuContent(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(MENU_CONTENT_SELECTOR) !== null;
}

/** content の id から、その層を開くトリガー（aria-controls）を探す */
export function findLayerTrigger(contentId: string): Element | null {
  return document.querySelector(`[aria-controls="${CSS.escape(contentId)}"]`);
}

/** 所属するポップオーバーの内側へポータルする */
export function layerContainer(anchor: Element | null): HTMLElement | null {
  return anchor?.closest<HTMLElement>(POPOVER_CONTENT_SELECTOR) ?? null;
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
