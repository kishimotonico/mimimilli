import {
  isHttpAbsoluteUrl,
  parseTag,
  tagEquals,
  type NormalizedTag,
  type UrlEntry,
} from "@mimimilli/shared";

const URL_HTTP_ONLY_MESSAGE = "httpまたはhttpsのURLだけを登録できます";
export const URL_REQUIRED_MESSAGE = "URLを入力してください";
const DEFAULT_URL_LABEL = "リンク";

type UrlDraftResult =
  | { kind: "cancel" }
  | { kind: "invalid"; message: string }
  | { kind: "entry"; entry: UrlEntry };

/** 関連URLの入力を、保存する値・取り消し・検証エラーのどれかにする。名前もURLも空なら取り消し */
export function readUrlDraft(draft: UrlEntry): UrlDraftResult {
  const url = draft.url.trim();
  if (!url) {
    return draft.label.trim()
      ? { kind: "invalid", message: URL_REQUIRED_MESSAGE }
      : { kind: "cancel" };
  }
  if (!isHttpAbsoluteUrl(url)) return { kind: "invalid", message: URL_HTTP_ONLY_MESSAGE };
  return { kind: "entry", entry: { label: draft.label.trim() || DEFAULT_URL_LABEL, url } };
}

/** 関連URLの1操作。index は操作した時点の並びでの位置 */
export type UrlOperation =
  | { kind: "add"; entry: UrlEntry }
  | { kind: "change"; index: number; before: UrlEntry; after: UrlEntry }
  | { kind: "remove"; index: number; entry: UrlEntry };

function sameEntry(a: UrlEntry, b: UrlEntry): boolean {
  return a.label === b.label && a.url === b.url;
}

/** 操作を当てた並び。変更・削除する位置の項目が操作を始めたときと違えば（他で変わった）null */
export function applyUrlOperation(urls: readonly UrlEntry[], op: UrlOperation): UrlEntry[] | null {
  switch (op.kind) {
    case "add":
      return [...urls, op.entry];
    case "change": {
      const current = urls[op.index];
      if (!current || !sameEntry(current, op.before)) return null;
      return urls.map((entry, i) => (i === op.index ? op.after : entry));
    }
    case "remove": {
      const current = urls[op.index];
      if (!current || !sameEntry(current, op.entry)) return null;
      return urls.filter((_, i) => i !== op.index);
    }
  }
}

function findEntry(urls: readonly UrlEntry[], entry: UrlEntry, near: number): number {
  if (urls[near] && sameEntry(urls[near], entry)) return near;
  return urls.findIndex((candidate) => sameEntry(candidate, entry));
}

function countEntry(urls: readonly UrlEntry[], entry: UrlEntry): number {
  return urls.filter((candidate) => sameEntry(candidate, entry)).length;
}

/**
 * 直前の操作を、今の並びに対して取り消した並び。applied は操作を当てた直後の並び。
 * 取り消す相手が見つからない、同じ名前とURLの項目の数が操作の直後と違う（どれが対象か特定できない）なら null
 */
export function revertUrlOperation(
  urls: readonly UrlEntry[],
  op: UrlOperation,
  applied: readonly UrlEntry[],
): UrlEntry[] | null {
  const target = op.kind === "change" ? op.after : op.entry;
  if (countEntry(urls, target) !== countEntry(applied, target)) return null;
  switch (op.kind) {
    case "add": {
      const index = findEntry(urls, op.entry, urls.length - 1);
      return index < 0 ? null : urls.filter((_, i) => i !== index);
    }
    case "change": {
      const index = findEntry(urls, op.after, op.index);
      return index < 0 ? null : urls.map((entry, i) => (i === index ? op.before : entry));
    }
    case "remove": {
      const next = [...urls];
      next.splice(Math.min(op.index, next.length), 0, op.entry);
      return next;
    }
  }
}

/**
 * 外したタグを元の位置へ戻した並び。original は外す直前の並び。
 * 今の並びに残る前のタグの直後、無ければ後ろのタグの直前に入れ、手がかりが無ければ末尾に付ける
 */
export function reinsertTag(
  current: readonly NormalizedTag[],
  tag: NormalizedTag,
  original: readonly NormalizedTag[],
): NormalizedTag[] {
  const at = original.findIndex((candidate) => tagEquals(candidate, tag));
  const positionOf = (neighbor: NormalizedTag) =>
    current.findIndex((candidate) => tagEquals(candidate, neighbor));
  const insertAt = (index: number) => [...current.slice(0, index), tag, ...current.slice(index)];
  if (at < 0) return [...current, tag];
  for (let i = at - 1; i >= 0; i--) {
    const index = positionOf(original[i]!);
    if (index >= 0) return insertAt(index + 1);
  }
  for (let i = at + 1; i < original.length; i++) {
    const index = positionOf(original[i]!);
    if (index >= 0) return insertAt(index);
  }
  return [...current, tag];
}

export function urlOperationMessage(op: UrlOperation): string {
  switch (op.kind) {
    case "add":
      return "関連URLを追加しました";
    case "change":
      return "関連URLを変更しました";
    case "remove":
      return `「${op.entry.label}」を削除しました`;
  }
}

export function tagOperationMessage(tag: string, kind: "add" | "remove"): string {
  const parsed = parseTag(tag);
  return `タグ「${parsed.value}」を${kind === "add" ? "追加" : "外"}しました`;
}

export const TITLE_CHANGED_MESSAGE = "タイトルを変更しました";
