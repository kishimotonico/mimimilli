import { useEffect } from "react";
import { SHORTCUTS } from "../../../shared/lib/shortcuts";
import { useLatest } from "../../../shared/lib/useLatest";
import { hasDialogLayer } from "../../../shared/ui/layer/layerDom";
import { useQueuePanelControls } from "./queuePanel";
import { isTypingTarget } from "./shortcutTarget";

/** Q を受けてキューを開閉してよいか。入力欄・メニュー・リスト・層の中、IME の変換中、ダイアログがある間は受けない */
export function acceptsQueueShortcut(event: KeyboardEvent): boolean {
  if (!SHORTCUTS.toggleQueue.matches(event) || event.isComposing || event.repeat) return false;
  if (event.defaultPrevented || hasDialogLayer()) return false;
  return !isTypingTarget(event.target);
}

/** Q でキューのパネルを開閉する */
export function useQueueShortcut() {
  const controls = useLatest(useQueuePanelControls());

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!acceptsQueueShortcut(event)) return;
      event.preventDefault();
      controls.current.toggle("key");
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [controls]);
}
