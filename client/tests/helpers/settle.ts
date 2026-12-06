import { act } from "@testing-library/react";

/** 保留中の非同期処理（microtask・setTimeout 0・次フレームの描画）を出尽くさせる。実時間の長さで待たない */
export async function settle(frames = 3): Promise<void> {
  await act(async () => {
    for (let i = 0; i < frames; i++) {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
  });
}
