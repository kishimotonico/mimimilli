import { EMPTY_QUERY, tryNormalizeQuery } from "@mimimilli/shared";
import { parseIntegerInput } from "../../numberInput";

/**
 * 長さの下書き（下限・上限の文字）が通るか。両方空は「まだ何も入れていない」ので通る扱い（赤くしない）。
 * 読めない整数、または shared の欄の検証（範囲・下限 ≤ 上限）に通らない下書きは通らない
 */
export function isDurationDraftValid(min: string, max: string): boolean {
  const minMin = parseIntegerInput(min);
  const maxMin = parseIntegerInput(max);
  if (minMin === "invalid" || maxMin === "invalid") return false;
  if (minMin === null && maxMin === null) return true;
  return tryNormalizeQuery({ ...EMPTY_QUERY, duration: { minMin, maxMin } }).ok;
}
