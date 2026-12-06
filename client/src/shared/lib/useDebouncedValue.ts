import { useEffect, useState } from "react";

/** 値の反映を delayMs だけ遅らせるデバウンスフック。
 *  immediate が true の間は待機なしで即時反映する（検索クリアの即時反映などに使う）。
 *  resetKey が変わった描画も待機なしで、同じ描画から今の値を返す（別の対象へ移ったとき、前の対象の値を残さない）。 */
export function useDebouncedValue<T>(
  value: T,
  delayMs: number,
  immediate = false,
  resetKey?: unknown,
): T {
  const [state, setState] = useState({ value, resetKey });
  const pending = immediate || !Object.is(state.resetKey, resetKey);

  if (pending && (!Object.is(state.value, value) || !Object.is(state.resetKey, resetKey))) {
    setState({ value, resetKey });
  }

  useEffect(() => {
    if (immediate) return;
    const timer = setTimeout(() => setState({ value, resetKey }), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs, immediate, resetKey]);

  return pending ? value : state.value;
}
