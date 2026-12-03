import { createElement, type ReactElement, type ReactNode } from "react";
import { act, fireEvent } from "@testing-library/react";
import { AnimatePresence } from "motion/react";

/** 本番の呼び出し側と同じく、ダイアログを AnimatePresence の直下に置く */
export function inPresence(ui: ReactElement): ReactElement {
  return createElement(AnimatePresence, null, ui);
}

// zag は外側クリックの購読を、開いた後の raf のさらに後の setTimeout(0) で始め、外側クリックの処理を押した次のフレームで行う
export const nextTimer = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
const nextFrame = () =>
  act(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));

export async function pressEscape(target: Element = document.activeElement ?? document.body) {
  await nextTimer();
  fireEvent.keyDown(target, { key: "Escape" });
  await act(async () => {});
}

/** 最前面のダイアログの backdrop（positioner）を押す */
export async function pressBackdrop() {
  await nextFrame();
  await nextTimer();
  const positioners = document.querySelectorAll('[data-scope="dialog"][data-part="positioner"]');
  const target = positioners[positioners.length - 1];
  if (!target) throw new Error("ダイアログの positioner がありません");
  fireEvent.pointerDown(target, { button: 0, pointerType: "mouse", clientX: 9999, clientY: 9999 });
  fireEvent.pointerUp(target, { button: 0, pointerType: "mouse" });
  fireEvent.click(target);
  await nextFrame();
}

/** render の wrapper に渡す。ルートがダイアログのときの AnimatePresence */
export function PresenceWrapper({ children }: { children: ReactNode }) {
  return createElement(AnimatePresence, null, children);
}
