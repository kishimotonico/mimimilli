import { createElement, type ReactElement, type ReactNode } from "react";
import { act, fireEvent } from "@testing-library/react";
import { AnimatePresence } from "motion/react";

/** 本番の呼び出し側と同じく、ダイアログを AnimatePresence の直下に置く */
export function inPresence(ui: ReactElement): ReactElement {
  return createElement(AnimatePresence, null, ui);
}

/** Ark の層は開いた次のフレームでキー・外側クリックの購読を始める */
async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 40));
  });
}

export async function pressEscape(target: Element = document.activeElement ?? document.body) {
  await settle();
  fireEvent.keyDown(target, { key: "Escape" });
  await settle();
}

/** 最前面のダイアログの backdrop（positioner）を押す */
export async function pressBackdrop() {
  await settle();
  const positioners = document.querySelectorAll('[data-scope="dialog"][data-part="positioner"]');
  const target = positioners[positioners.length - 1];
  if (!target) throw new Error("ダイアログの positioner がありません");
  fireEvent.pointerDown(target, { button: 0, pointerType: "mouse" });
  fireEvent.pointerUp(target, { button: 0, pointerType: "mouse" });
  fireEvent.click(target);
  await settle();
}

/** render の wrapper に渡す。ルートがダイアログのときの AnimatePresence */
export function PresenceWrapper({ children }: { children: ReactNode }) {
  return createElement(AnimatePresence, null, children);
}
