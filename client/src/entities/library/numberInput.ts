/** 数の入力（全角も可）を整数に読む。空は null、整数でなければ "invalid"。範囲の検証は shared の欄のスキーマに任せる */
export function parseIntegerInput(text: string): number | null | "invalid" {
  const normalized = text.normalize("NFKC").trim();
  if (normalized === "") return null;
  return /^\d{1,9}$/.test(normalized) ? Number(normalized) : "invalid";
}
