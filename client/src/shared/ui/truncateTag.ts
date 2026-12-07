const ELLIPSIS = "…";

/** 省いた文字を `…` にして maxChars 以内にする（全角も1文字）。prefix は必ず残し、値は真ん中を省いて最後のスラッシュより後ろを残す */
export function truncateTag(tag: string, maxChars: number): string {
  if ([...tag].length <= maxChars) return tag;

  const [prefix = "", ...values] = tag.split("/");
  const cut = (text: string, room: number) =>
    room >= [...text].length
      ? text
      : `${[...text].slice(0, Math.max(room - 1, 0)).join("")}${ELLIPSIS}`;
  const length = (text: string) => [...text].length;

  // スラッシュの無いタグ: 末尾を省く
  if (values.length === 0) return cut(tag, maxChars);

  const last = values[values.length - 1]!;
  if (values.length >= 3) {
    // aa/bb/cc/dd/最後 → aa/bb/…/最後
    const head = `${prefix}/${values[0]}/${ELLIPSIS}/`;
    if (length(head) + length(last) <= maxChars) return `${head}${last}`;
    const room = maxChars - length(head);
    if (room >= 2) return `${head}${cut(last, room)}`;
  }
  if (values.length >= 2) {
    // aa/bb/最後 → aa/…/最後
    const head = `${prefix}/${ELLIPSIS}/`;
    if (length(head) + length(last) <= maxChars) return `${head}${last}`;
    const room = maxChars - length(head);
    if (room >= 2) return `${head}${cut(last, room)}`;
  }
  // 値が1段のタグ、または prefix だけで収まらない: prefix を残して値の末尾を省く
  const value = values.join("/");
  return `${prefix}/${cut(value, Math.max(maxChars - length(prefix) - 1, 1))}`;
}
