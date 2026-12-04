const TEXT_INPUT_TYPES = new Set([
  "",
  "text",
  "search",
  "url",
  "tel",
  "email",
  "password",
  "number",
]);

function isEditableTarget(target: Element): boolean {
  if (target instanceof HTMLElement && target.isContentEditable) return true;
  if (target.closest('[contenteditable=""], [contenteditable="true"]')) return true;
  const field = target.closest("input, textarea");
  if (field instanceof HTMLTextAreaElement) return true;
  return field instanceof HTMLInputElement && TEXT_INPUT_TYPES.has(field.type);
}

function isOnSelectedText(event: MouseEvent): boolean {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed) return false;
  for (let i = 0; i < selection.rangeCount; i += 1) {
    for (const rect of selection.getRangeAt(i).getClientRects()) {
      if (
        event.clientX >= rect.left &&
        event.clientX <= rect.right &&
        event.clientY >= rect.top &&
        event.clientY <= rect.bottom
      ) {
        return true;
      }
    }
  }
  return false;
}

/** 入力欄・編集可能領域の上と、選択中のテキストの上。ここではブラウザのメニューに任せる */
export function isBrowserContextMenuException(event: MouseEvent): boolean {
  const { target } = event;
  if (target instanceof Element && isEditableTarget(target)) return true;
  return isOnSelectedText(event);
}

/**
 * アプリ全体でブラウザの右クリックメニューを止める（ADR-0045）。
 * 例外のときは capture 段で伝播を止め、アプリのメニュー（ContextTrigger）にも届けずブラウザに任せる。
 * それ以外は、アプリのメニューが処理したあとで既定動作を止める。
 */
export function installBrowserContextMenuGuard(): () => void {
  const onCapture = (event: MouseEvent) => {
    if (isBrowserContextMenuException(event)) event.stopPropagation();
  };
  const onBubble = (event: MouseEvent) => {
    if (!event.defaultPrevented) event.preventDefault();
  };
  document.addEventListener("contextmenu", onCapture, true);
  document.addEventListener("contextmenu", onBubble);
  return () => {
    document.removeEventListener("contextmenu", onCapture, true);
    document.removeEventListener("contextmenu", onBubble);
  };
}
