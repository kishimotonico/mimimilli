// ドラッグで運ぶデータ（作品・トラック行・プレイリストの項目）から ItemRef[] への変換（ADR-0053「UI: 足す入口」）。
// キューへのドロップとプレイリストへのドロップが、同じものを読む。

import type { ItemRef } from "@mimimilli/shared";
import { trackDragOf } from "../../work/model/trackDrag";
import { workDragIds } from "../../work/model/workDrag";
import { playlistItemDragOf, type PlaylistItemDrag } from "./itemDrag";

/** キューやプレイリストへ足せるドラッグ。作品（表示順）・作品ページのトラック1行・プレイリストの項目 */
export type RefDrag =
  | { kind: "works"; ids: readonly string[] }
  | { kind: "track"; workId: string; trackId: string }
  | { kind: "playlist-items"; drag: PlaylistItemDrag };

export function refDragOf(data: Record<string | symbol, unknown>): RefDrag | null {
  const ids = workDragIds(data);
  if (ids) return { kind: "works", ids };
  const track = trackDragOf(data);
  if (track) return { kind: "track", ...track };
  const drag = playlistItemDragOf(data);
  return drag ? { kind: "playlist-items", drag } : null;
}

export const isRefDrag = ({ source }: { source: { data: Record<string | symbol, unknown> } }) =>
  refDragOf(source.data) !== null;

/**
 * 運んでいるものの ItemRef の列。プレイリストの項目は、再生できる項目（playableItemIds）だけを残す。
 * playableItemIds が null（画面のデータが無い）ときは全部を渡し、入れられるかは落とした先に任せる
 */
export function dragItemRefs(
  drag: RefDrag,
  playableItemIds: ReadonlySet<string> | null,
): ItemRef[] {
  switch (drag.kind) {
    case "works":
      return drag.ids.map((workId) => ({ kind: "work", workId }));
    case "track":
      return [{ kind: "track", workId: drag.workId, trackId: drag.trackId }];
    case "playlist-items": {
      const { itemIds, refs } = drag.drag;
      return refs.filter((_, index) => {
        const id = itemIds[index];
        return playableItemIds === null || (id !== undefined && playableItemIds.has(id));
      });
    }
  }
}
