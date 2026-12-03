import { isHttpAbsoluteUrl, parseTag, type UrlEntry } from "@mimimilli/shared";

export const URL_HTTP_ONLY_MESSAGE = "httpまたはhttpsのURLだけを登録できます";
export const URL_REQUIRED_MESSAGE = "URLを入力してください";
const DEFAULT_URL_LABEL = "リンク";

export type UrlDraftResult =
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

/** 直前の操作を、今の並びに対して取り消した並び。取り消す相手が見つからなければ null */
export function revertUrlOperation(urls: readonly UrlEntry[], op: UrlOperation): UrlEntry[] | null {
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
      if (urls.some((entry) => sameEntry(entry, op.entry))) return null;
      const next = [...urls];
      next.splice(Math.min(op.index, next.length), 0, op.entry);
      return next;
    }
  }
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
