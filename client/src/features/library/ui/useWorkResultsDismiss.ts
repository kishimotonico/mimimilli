import { useStore } from "jotai";
import { useEffect, type RefObject } from "react";
import { layerAtom } from "../../../entities/navigation/model/appRouteStore";
import { hasDialogLayer, LAYER_CONTENT_SELECTOR } from "../../../shared/ui/layer/layerDom";

// 作品グリッド・作品リストの両方が使う結果面共通のEscape/背景クリック選択解除。
export function useWorkResultsDismiss(
  isWorkSelected: boolean,
  onDeselect: () => void,
  scrollRef: RefObject<HTMLDivElement | null>,
  itemSelector: string,
) {
  const store = useStore();
  useEffect(() => {
    if (!isWorkSelected) return;

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (store.get(layerAtom) !== null) return;

      const target = event.target instanceof Element ? event.target : null;
      if (
        hasDialogLayer() ||
        target?.closest(LAYER_CONTENT_SELECTOR) ||
        target?.closest('input, textarea, select, [contenteditable="true"], [aria-expanded="true"]')
      ) {
        return;
      }

      onDeselect();
    };

    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [isWorkSelected, onDeselect, store]);

  useEffect(() => {
    if (!isWorkSelected) return;
    const scroll = scrollRef.current;
    if (!scroll) return;

    const handleBackgroundClick = (event: MouseEvent) => {
      const target = event.target;
      if (target instanceof Element && target.closest(itemSelector)) return;
      onDeselect();
    };

    scroll.addEventListener("click", handleBackgroundClick);
    return () => scroll.removeEventListener("click", handleBackgroundClick);
  }, [isWorkSelected, onDeselect, scrollRef, itemSelector]);
}
