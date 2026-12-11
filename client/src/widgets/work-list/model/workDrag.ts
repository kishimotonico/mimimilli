// 作品の行・タイルをドラッグして運ぶデータ（ADR-0045）。落とす側は、このデータを workDragIds で読む。

const WORK_DRAG_TYPE = "work";

type WorkDragData = {
  type: typeof WORK_DRAG_TYPE;
  ids: readonly string[];
};

export function workDragData(ids: readonly string[]): WorkDragData {
  return { type: WORK_DRAG_TYPE, ids };
}

/** 運ぶ作品IDを一覧の表示順に並べる。一覧に無い作品は後ろへ、渡された順のまま */
export function inListOrder(ids: readonly string[], list: readonly { id: string }[]): string[] {
  const wanted = new Set(ids);
  const ordered = list.filter((item) => wanted.has(item.id)).map((item) => item.id);
  const placed = new Set(ordered);
  return [...ordered, ...ids.filter((id) => !placed.has(id))];
}

/** 作品のドラッグなら運んでいる作品ID、ほかのドラッグなら null */
export function workDragIds(data: Record<string | symbol, unknown>): readonly string[] | null {
  return data.type === WORK_DRAG_TYPE && Array.isArray(data.ids)
    ? (data.ids as readonly string[])
    : null;
}
