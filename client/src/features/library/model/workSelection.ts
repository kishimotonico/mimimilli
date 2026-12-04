// 作品一覧の選択の状態遷移（ADR-0045）。選択は作品IDの集合で、範囲選択のアンカーと
// 範囲の先端（カーソル）を持つ。React にも route にも依存しない。

export interface WorkSelection {
  readonly ids: ReadonlySet<string>;
  /** 範囲選択の起点。Shift 操作では動かない */
  readonly anchorId: string | null;
  /** 範囲の先端。roving tabindex の現在位置でもある */
  readonly cursorId: string | null;
}

export const EMPTY_WORK_SELECTION: WorkSelection = {
  ids: new Set(),
  anchorId: null,
  cursorId: null,
};

export function singleWorkSelection(id: string | null): WorkSelection {
  if (id === null) return EMPTY_WORK_SELECTION;
  return { ids: new Set([id]), anchorId: id, cursorId: id };
}

/** URL の `?work=` を単一選択の正とし、保持している状態がそれと食い違うなら単一選択に直す。
 *  複数選択（2件以上）は URL に載らない（`?work=` は null）。 */
export function resolveWorkSelection(
  state: WorkSelection,
  urlWorkId: string | null,
): WorkSelection {
  const size = state.ids.size;
  if (size >= 2 && urlWorkId === null) return state;
  if (size === 1 && urlWorkId !== null && state.ids.has(urlWorkId)) return state;
  if (size === 0 && urlWorkId === null) return state;
  return singleWorkSelection(urlWorkId);
}

/** URL の `?work=` に載せる値。1件のときだけその作品、0件・2件以上は null */
export function urlWorkIdOfSelection(selection: WorkSelection): string | null {
  if (selection.ids.size !== 1) return null;
  return selection.ids.values().next().value ?? null;
}

/** 普通のクリックと修飾キーなしの矢印。移った先だけを選び、アンカーにする */
export function selectOnlyWork(id: string): WorkSelection {
  return singleWorkSelection(id);
}

/** Ctrl/Cmd+クリック。追加・解除した作品がアンカーとカーソルになる */
export function toggleWork(selection: WorkSelection, id: string): WorkSelection {
  const ids = new Set(selection.ids);
  if (!ids.delete(id)) ids.add(id);
  return { ids, anchorId: id, cursorId: id };
}

/** Shift+クリックと Shift+矢印。アンカーから id までを選び直す。アンカーは動かさない。
 *  アンカーか id が order に無ければ id だけを選ぶ */
export function extendToWork(
  selection: WorkSelection,
  order: readonly string[],
  id: string,
): WorkSelection {
  const to = order.indexOf(id);
  const from = selection.anchorId === null ? -1 : order.indexOf(selection.anchorId);
  if (to < 0 || from < 0) return singleWorkSelection(id);
  const [start, end] = from <= to ? [from, to] : [to, from];
  return {
    ids: new Set(order.slice(start, end + 1)),
    anchorId: selection.anchorId,
    cursorId: id,
  };
}

/** Ctrl/Cmd+A。ids を全部選ぶ。カーソルとアンカーは、フォーカス中の作品、無ければ今のカーソル、
 *  どちらも ids に無ければ先頭 */
export function selectAllWorks(
  selection: WorkSelection,
  ids: readonly string[],
  focusedId: string | null = null,
): WorkSelection {
  const first = ids[0];
  if (first === undefined) return selection;
  const set = new Set(ids);
  const cursorId =
    [focusedId, selection.cursorId].find((id): id is string => id !== null && set.has(id)) ?? first;
  return { ids: set, anchorId: cursorId, cursorId };
}

/** 作品への操作（右クリックメニュー・ドラッグ）の対象。その作品が選択の中なら選択全体、外ならその1件 */
export function targetWorkIds(selectedIds: ReadonlySet<string>, id: string): string[] {
  return selectedIds.has(id) ? [...selectedIds] : [id];
}

/** カーソルとアンカーを id へ移す。選択の外の作品なら変えない */
export function moveWorkCursor(selection: WorkSelection, id: string): WorkSelection {
  if (!selection.ids.has(id) || (selection.cursorId === id && selection.anchorId === id)) {
    return selection;
  }
  return { ids: selection.ids, anchorId: id, cursorId: id };
}

/** 選択を known との積にする。変わらなければ同じ参照を返す */
export function intersectWorkSelection(
  selection: WorkSelection,
  known: ReadonlySet<string>,
): WorkSelection {
  const ids = new Set<string>();
  for (const id of selection.ids) if (known.has(id)) ids.add(id);
  if (ids.size === selection.ids.size) return selection;
  const keep = (id: string | null) => (id !== null && known.has(id) ? id : null);
  return { ids, anchorId: keep(selection.anchorId), cursorId: keep(selection.cursorId) };
}
