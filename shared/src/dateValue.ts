// 日付・年の値の検証。どのモジュールも import しない葉（条件・グループの絞り込みが共通で使う）。

/** 年の値の形。範囲は isYearValue で確かめる */
export const YEAR_VALUE_PATTERN = /^\d{4}$/;

export const MIN_YEAR = 1970;
/** 範囲の終わりの翌日・年の翌年の1月1日が4桁の年に収まる上限 */
const MAX_YEAR = 9998;

export function isYearValue(value: string): boolean {
  if (!YEAR_VALUE_PATTERN.test(value)) return false;
  const year = Number(value);
  return year >= MIN_YEAR && year <= MAX_YEAR;
}

/** 実在する日付の YYYY-MM-DD（1970〜9998年） */
export type IsoDate = string & { readonly __isoDateBrand: unique symbol };

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isIsoDate(value: string): value is IsoDate {
  const match = ISO_DATE_PATTERN.exec(value);
  if (match === null) return false;
  if (!isYearValue(match[1]!)) return false;
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1) return false;
  return day <= new Date(Date.UTC(Number(match[1]), month, 0)).getUTCDate();
}

export function parseIsoDate(value: string): IsoDate | null {
  return isIsoDate(value) ? value : null;
}
