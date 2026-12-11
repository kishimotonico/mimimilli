import { useEffect } from "react";
import { useSetAtom } from "jotai";
import { activeModalAtom } from "../../../shared/model/activeModalAtom";
import { SHORTCUTS } from "../../../shared/lib/shortcuts";
import { hasDialogLayer } from "../../../shared/ui/layer/layerDom";

/**
 * Ctrl+K（Mac は ⌘K）でパレットを開く。どの画面でも開く。
 * ダイアログが開いているときは開かない。ほかの入力の中では横取りしない（`data-search-shortcut-scope` の中の入力は除く）。
 * 開いている層（メニュー・ポップオーバー・セレクトなど）は、DialogLayer が先に閉じてから描く
 */
export function useCommandPaletteShortcut(): void {
  const setActiveModal = useSetAtom(activeModalAtom);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!SHORTCUTS.openPalette.matches(event) || event.isComposing) return;
      if (hasDialogLayer()) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      const isEditable =
        target?.tagName === "INPUT" || target?.tagName === "TEXTAREA" || target?.isContentEditable;
      if (isEditable && !target?.closest("[data-search-shortcut-scope]")) return;
      event.preventDefault();
      setActiveModal({ kind: "palette" });
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [setActiveModal]);
}
