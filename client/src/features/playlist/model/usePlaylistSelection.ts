// プレイリストの画面の選択（項目 ID）。一覧が消えても（全部外して空の表示になっても）残り、
// 元に戻したあとに戻った項目を選べる。別のプレイリストへ移ったら空に戻り、前のプレイリストの
// 項目 ID は入らない。

import { useCallback, useRef, useState, type SetStateAction } from "react";
import { EMPTY_WORK_SELECTION, type WorkSelection } from "../../../entities/library/workSelection";

interface Scoped {
  playlistId: string | null;
  selection: WorkSelection;
}

export interface PlaylistSelection {
  selection: WorkSelection;
  setSelection: (next: SetStateAction<WorkSelection>) => void;
  /** 元に戻したあとに、戻った項目（並びの順）を選ぶ。その間に別のプレイリストへ移っていたら何もしない */
  selectRestored: (playlistId: string, itemIds: readonly string[]) => void;
}

export function usePlaylistSelection(playlistId: string | null): PlaylistSelection {
  const [state, setState] = useState<Scoped>({
    playlistId,
    selection: EMPTY_WORK_SELECTION,
  });
  const current = useRef(playlistId);
  current.current = playlistId;
  const selection = state.playlistId === playlistId ? state.selection : EMPTY_WORK_SELECTION;

  const setSelection = useCallback(
    (next: SetStateAction<WorkSelection>) =>
      setState((previous) => {
        const base = previous.playlistId === playlistId ? previous.selection : EMPTY_WORK_SELECTION;
        return { playlistId, selection: typeof next === "function" ? next(base) : next };
      }),
    [playlistId],
  );

  const selectRestored = useCallback((forId: string, itemIds: readonly string[]) => {
    if (forId !== current.current) return;
    setState({
      playlistId: forId,
      selection: {
        ids: new Set(itemIds),
        anchorId: itemIds[0] ?? null,
        cursorId: itemIds[itemIds.length - 1] ?? null,
      },
    });
  }, []);

  return { selection, setSelection, selectRestored };
}
