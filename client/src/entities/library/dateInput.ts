// 日付の入力の読み書き。入力は 2026/12/01・2026-12-01・20261201 を受け、値は YYYY-MM-DD（shared の IsoDate）にする。
// 日の区切り（タイムゾーン）はサーバーが決めるので、ここでは変換せず、見えている日付をそのまま使う。
import { parseIsoDate, type IsoDate } from "@mimimilli/shared";

const FORMS = [
  /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/,
  /^(\d{4})-(\d{1,2})-(\d{1,2})$/,
  /^(\d{4})(\d{2})(\d{2})$/,
];

/** 全角の数字・区切りも半角に読み替えて、3つの書き方のどれかなら IsoDate。実在しない日付・範囲外の年は null */
export function parseDateInput(text: string): IsoDate | null {
  // 全角の区切りは NFKC で半角になる。長音（ー）・マイナス記号（−）・ハイフン（‐）は、日本語入力でハイフンの代わりに出るので読み替える
  const normalized = text
    .normalize("NFKC")
    .trim()
    .replace(/[ー−‐]/g, "-");
  for (const form of FORMS) {
    const match = form.exec(normalized);
    if (match === null) continue;
    const [, year, month, day] = match;
    return parseIsoDate(`${year}-${month!.padStart(2, "0")}-${day!.padStart(2, "0")}`);
  }
  return null;
}

/** 入力欄に出す書き方（YYYY/MM/DD） */
export function formatDateInput(date: IsoDate): string {
  return date.replace(/-/g, "/");
}
