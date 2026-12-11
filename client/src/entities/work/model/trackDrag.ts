// 作品ページのトラック行をドラッグして運ぶデータ。落とす側は、このデータを trackDragOf で読む。

const TRACK_DRAG_TYPE = "track";

export interface TrackDrag {
  workId: string;
  trackId: string;
}

export function trackDragData({ workId, trackId }: TrackDrag) {
  return { type: TRACK_DRAG_TYPE, workId, trackId };
}

/** トラック行のドラッグなら運んでいるトラック、ほかのドラッグなら null */
export function trackDragOf(data: Record<string | symbol, unknown>): TrackDrag | null {
  return data.type === TRACK_DRAG_TYPE &&
    typeof data.workId === "string" &&
    typeof data.trackId === "string"
    ? { workId: data.workId, trackId: data.trackId }
    : null;
}
