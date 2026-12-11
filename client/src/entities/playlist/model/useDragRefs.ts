import { useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { ItemRef, PlaylistContents } from "@mimimilli/shared";
import { PLAYLIST_QUERY_KEYS } from "../queryKeys";
import { dragItemRefs, type RefDrag } from "./dragRefs";
import { isPlayableItem } from "./playlistItems";

/** ドラッグで運んでいるものを ItemRef の列にする。灰色の項目は、元のプレイリストの画面のデータから引いて除く */
export function useDragRefs(): (drag: RefDrag) => ItemRef[] {
  const queryClient = useQueryClient();
  return useCallback(
    (drag) => {
      if (drag.kind !== "playlist-items") return dragItemRefs(drag, null);
      const contents = queryClient.getQueryData<PlaylistContents>(
        PLAYLIST_QUERY_KEYS.detail(drag.drag.playlistId),
      );
      const playable = contents
        ? new Set(contents.items.filter(isPlayableItem).map((item) => item.id))
        : null;
      return dragItemRefs(drag, playable);
    },
    [queryClient],
  );
}
