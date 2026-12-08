import { useEffect, useState } from "react";

/** 値の反映を delayMs だけ遅らせるデバウンスフック。待っている間は前の値を返し、続けて変わったときは最後の値だけが delayMs 後に反映される */
export function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [settled, setSettled] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);

  return settled;
}
