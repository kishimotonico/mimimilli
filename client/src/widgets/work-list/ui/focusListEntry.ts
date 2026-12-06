import { isFocusLost } from "../../../shared/lib/isFocusLost";

/** 一覧の移し先。一覧（[data-work-list]）は画面に1つだけ描画される前提で document から探す。指定した行（描画されていれば）、無ければ roving の行（tabindex=0）、行が無ければ（空の一覧）コンテナ。
 *  excludeIds の行（外れる行）は移し先にしない */
export function focusListEntry(workId: string | null = null, excludeIds: readonly string[] = []) {
  findListEntry(workId, excludeIds)?.focus({ preventScroll: true });
}

export function findListEntry(
  workId: string | null = null,
  excludeIds: readonly string[] = [],
): HTMLElement | null {
  const list = document.querySelector<HTMLElement>("[data-work-list]");
  const row =
    workId === null
      ? null
      : list?.querySelector<HTMLElement>(`[data-work-id="${CSS.escape(workId)}"]`);
  const roving = list?.querySelector<HTMLElement>("[data-work-id][tabindex='0']");
  const rovingEntry = roving && !excludeIds.includes(roving.dataset.workId ?? "") ? roving : null;
  return row ?? rovingEntry ?? list ?? null;
}

/**
 * 作品が一覧から消えたあと、フォーカスが消えた詳細の中にあった（消える前に求める）か失われているときだけ、
 * 隣の行（無ければ外れない roving の行、無ければコンテナ）へ移す。ユーザーが他へ移していたら動かさない。
 * removedIds は外れる作品。一覧の描き直しが遅れて行がまだ残っていても、その行へは移さない
 */
export function focusListAfterRemoval(
  workId: string | null,
  wasInRemovedRoot: boolean,
  removedIds: readonly string[] = [],
) {
  if (wasInRemovedRoot || isFocusLost()) focusListEntry(workId, removedIds);
}

/**
 * 解除できなかった作品の先頭へ、カーソルとそろえてフォーカスを移す（roving の矢印の起点を食い違わせない）。
 * 一覧の中の別の行にあっても移す。ユーザーが一覧の外へ移していたら動かさない
 */
export function focusListAfterFailedRemoval(workId: string, wasInRemovedRoot: boolean) {
  const inList = document.activeElement?.closest("[data-work-list]") != null;
  if (inList || wasInRemovedRoot || isFocusLost()) focusListEntry(workId);
}
