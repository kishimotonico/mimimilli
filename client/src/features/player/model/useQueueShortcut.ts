import { useEffect } from "react";
import { SHORTCUTS } from "../../../shared/lib/shortcuts";
import { useLatest } from "../../../shared/lib/useLatest";
import { hasDialogLayer, LAYER_CONTENT_SELECTOR } from "../../../shared/ui/layer/layerDom";
import { useQueuePanelControls } from "./queuePanel";

const TEXT_INPUT_SELECTOR =
  'input, textarea, select, [contenteditable]:not([contenteditable="false"])';

/** Q でキューのパネルを開閉する。入力欄・メニューの中・ダイアログがある間は効かない */
export function useQueueShortcut() {
  const controls = useLatest(useQueuePanelControls());

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!SHORTCUTS.toggleQueue.matches(event) || event.isComposing || event.repeat) return;
      if (event.defaultPrevented || hasDialogLayer()) return;
      const target = event.target;
      if (
        target instanceof Element &&
        (target.closest(TEXT_INPUT_SELECTOR) || target.closest(LAYER_CONTENT_SELECTOR))
      ) {
        return;
      }
      event.preventDefault();
      controls.current.toggle("key");
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [controls]);
}
