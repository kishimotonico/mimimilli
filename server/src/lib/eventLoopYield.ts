const DEFAULT_SLICE_MS = 20;

/** 同期処理を長く回す一括ループが、他のリクエスト（音声配信など）を待たせないよう、一定時間ごとにイベントループへ返す。 */
export function createEventLoopYielder(sliceMs: number = DEFAULT_SLICE_MS): () => Promise<void> {
  let sliceStart = performance.now();
  return async () => {
    if (performance.now() - sliceStart < sliceMs) return;
    await new Promise<void>((resolve) => setImmediate(resolve));
    sliceStart = performance.now();
  };
}
