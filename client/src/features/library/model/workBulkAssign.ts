// お気に入り・タグ1つの一括付与のトーストの文言（ADR-0045「取り消し方」）

import type { WorkDropAction } from "./workDrag";

export interface WorkBulkAssignOutcome {
  /** 値が変わった作品の数 */
  changed: number;
  /** 失敗した作品の数 */
  failed: number;
  /** 対象の数 */
  total: number;
}

export interface WorkBulkAssignMessages {
  /** 元に戻すを添える成功の文言。変わった作品が無ければ null */
  done: string | null;
  /** 元に戻すなしの文言（すでに付いている） */
  already: string | null;
  /** 一部・全部の失敗 */
  failed: string | null;
}

export function workBulkAssignMessages(
  action: WorkDropAction,
  { changed, failed, total }: WorkBulkAssignOutcome,
): WorkBulkAssignMessages {
  const unchanged = total - changed - failed;
  const done =
    changed === 0
      ? null
      : action.kind === "bookmark"
        ? changed === 1
          ? "お気に入りに追加しました"
          : `${changed}件をお気に入りに追加しました`
        : changed === 1
          ? `「${action.tag}」を付けました`
          : `${changed}件に「${action.tag}」を付けました`;
  const already =
    changed === 0 && unchanged > 0
      ? action.kind === "bookmark"
        ? "すでにお気に入りです"
        : `すでに「${action.tag}」が付いています`
      : null;
  return { done, already, failed: failed > 0 ? `${failed}件は付けられませんでした` : null };
}

/** 一括付与そのものが失敗したとき */
export function workBulkAssignErrorMessage(action: WorkDropAction): string {
  return action.kind === "bookmark"
    ? "お気に入りに追加できませんでした"
    : `「${action.tag}」を付けられませんでした`;
}
