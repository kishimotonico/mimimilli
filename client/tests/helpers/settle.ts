import { act } from "@testing-library/react";

/**
 * 保留中の非同期処理（microtask・setTimeout 0）と、happy-dom の requestAnimationFrame（実タイマー）の
 * 発火を frames 回待つ。実時間のタイマーを使うので、fake timers の下では進まず使えない
 */
export async function settle(frames = 3): Promise<void> {
  await act(async () => {
    for (let i = 0; i < frames; i++) {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
  });
}
