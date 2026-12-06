/** 描画中に別コンポーネントの state を更新した React の警告。setup がテストを失敗させる */
export function isRenderPhaseUpdateWarning(message: string): boolean {
  return message.includes("Cannot update a component") && message.includes("while rendering");
}

export function consoleMessage(args: readonly unknown[]): string {
  return args.map(String).join(" ");
}

/**
 * 想定している console.error だけを黙らせる。ほかは元の console.error へ流すので、
 * setup の描画中更新の検出は黙らされない。isExpected を省くと、描画中更新の警告以外をすべて黙らせる。
 * 戻り値のスパイは黙らせた呼び出しも含めて全呼び出しを記録する。テストごとに restoreMocks が元へ戻す
 */
export function silenceConsoleError(isExpected?: (message: string) => boolean) {
  const forward = console.error;
  const expected = isExpected ?? ((message: string) => !isRenderPhaseUpdateWarning(message));
  return vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
    if (!expected(consoleMessage(args))) forward(...args);
  });
}
