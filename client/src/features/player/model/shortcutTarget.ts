import { LAYER_CONTENT_SELECTOR } from "../../../shared/ui/layer/layerDom";

/** 文字を打つ・リストから選ぶ要素。ネイティブ操作を優先し、グローバルショートカットを効かせない */
const TYPING_SELECTOR = [
  "input",
  "textarea",
  "select",
  '[contenteditable]:not([contenteditable="false"])',
  '[role="menu"]',
  '[role="listbox"]',
].join(", ");

/** キーの行き先が入力欄・メニュー・リスト・層（ポップオーバーなど）の中か */
export function isTypingTarget(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    (target.closest(TYPING_SELECTOR) !== null || target.closest(LAYER_CONTENT_SELECTOR) !== null)
  );
}
