export interface Shortcut {
  /** 表示するキー。1要素が1つの kbd */
  readonly keys: readonly string[];
  readonly matches: (event: KeyboardEvent) => boolean;
}

const IS_MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
export const MOD_LABEL = IS_MAC ? "⌘" : "Ctrl";

/** 表示するキーとハンドラの判定をここで対にする。ガード（入力欄・ダイアログなど）は各ハンドラが持つ。 */
export const SHORTCUTS = {
  togglePlay: { keys: ["Space"], matches: (e) => e.code === "Space" },
  seekBackward: { keys: ["←"], matches: (e) => e.code === "ArrowLeft" },
  seekForward: { keys: ["→"], matches: (e) => e.code === "ArrowRight" },
  toggleSidebar: {
    keys: [MOD_LABEL, "B"],
    matches: (e) =>
      e.key.toLowerCase() === "b" && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey,
  },
  openPalette: {
    keys: [MOD_LABEL, "K"],
    matches: (e) =>
      e.key.toLowerCase() === "k" && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey,
  },
  toggleQueue: {
    keys: ["Q"],
    matches: (e) =>
      e.key.toLowerCase() === "q" && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey,
  },
  exitFocusMode: { keys: ["Esc"], matches: (e) => e.key === "Escape" },
  clearSelection: { keys: ["Esc"], matches: (e) => e.key === "Escape" },
} as const satisfies Record<string, Shortcut>;
