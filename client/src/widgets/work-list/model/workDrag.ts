// 作品の行・タイルをドラッグして運ぶデータ（ADR-0045）。落とす側は、このデータを workDragIds で読む。

export const WORK_DRAG_TYPE = "work";

export type WorkDragData = {
  type: typeof WORK_DRAG_TYPE;
  ids: readonly string[];
};

export function workDragData(ids: readonly string[]): WorkDragData {
  return { type: WORK_DRAG_TYPE, ids };
}

/** 作品のドラッグなら運んでいる作品ID、ほかのドラッグなら null */
export function workDragIds(data: Record<string | symbol, unknown>): readonly string[] | null {
  return data.type === WORK_DRAG_TYPE && Array.isArray(data.ids)
    ? (data.ids as readonly string[])
    : null;
}
