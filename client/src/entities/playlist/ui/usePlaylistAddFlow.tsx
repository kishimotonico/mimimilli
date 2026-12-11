import { useState, type ReactNode } from "react";
import { AnimatePresence } from "motion/react";
import type { ItemRef, Playlist } from "@mimimilli/shared";
import { useAddToPlaylist } from "../model/useAddToPlaylist";
import NewPlaylistDialog from "./NewPlaylistDialog";

export interface PlaylistAddFlow {
  add: (playlist: Playlist, refs: readonly ItemRef[]) => void;
  /** 「新しいプレイリスト…」の名前の確認を開く */
  requestNew: (refs: readonly ItemRef[]) => void;
  /** 描画に含める */
  dialog: ReactNode;
}

/**
 * 「プレイリストに追加 ▸」を持つメニューの受け皿。足す口とトーストの発行元を1つにし、続けて足したら前のトーストを置き換える。
 * メニューを持つ widget で1回だけ呼ぶ
 */
export function usePlaylistAddFlow(): PlaylistAddFlow {
  const { add, createAndAdd } = useAddToPlaylist();
  const [newRefs, setNewRefs] = useState<readonly ItemRef[] | null>(null);
  return {
    add: (playlist, refs) => void add(playlist, refs),
    requestNew: setNewRefs,
    dialog: (
      <AnimatePresence>
        {newRefs && (
          <NewPlaylistDialog
            key="new-playlist"
            refs={newRefs}
            createAndAdd={createAndAdd}
            onClose={() => setNewRefs(null)}
          />
        )}
      </AnimatePresence>
    ),
  };
}
