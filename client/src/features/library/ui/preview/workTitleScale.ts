export type WorkTitleScale = "normal" | "long" | "xlong";

const LONG_TITLE_MIN_LENGTH = 33;
const XLONG_TITLE_MIN_LENGTH = 57;

/** 長いタイトルは全文を出したまま、文字数で文字サイズを段階的に下げる。 */
export function workTitleScale(title: string): WorkTitleScale {
  const length = [...title].length;
  if (length >= XLONG_TITLE_MIN_LENGTH) return "xlong";
  if (length >= LONG_TITLE_MIN_LENGTH) return "long";
  return "normal";
}
