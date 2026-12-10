import { useCallback } from "react";
import { useAtomValue } from "jotai";
import type { Work } from "@mimimilli/shared";
import {
  playerIsPlayingOrLoadingAtom,
  playingTrackIdAtom,
  playingWorkIdAtom,
} from "../../../entities/player/model/atoms";

interface UseLibraryPreviewActionsOptions {
  selectedWork: Work | null;
  openWorkPage: (workId: string) => void;
}

/** 選択中作品プレビューの操作ハンドラーと、その作品が再生中かどうかの判定をまとめる。 */
export function useLibraryPreviewActions({
  selectedWork,
  openWorkPage,
}: UseLibraryPreviewActionsOptions) {
  const playingWorkId = useAtomValue(playingWorkIdAtom);
  const playingTrackId = useAtomValue(playingTrackIdAtom);
  const isPlaybackActive = useAtomValue(playerIsPlayingOrLoadingAtom);
  const isSelectedWorkPlaying = Boolean(selectedWork) && playingWorkId === selectedWork?.id;

  const handleOpenWorkPage = useCallback(() => {
    if (selectedWork) openWorkPage(selectedWork.id);
  }, [selectedWork, openWorkPage]);

  return {
    isPlaybackActive,
    playingTrackIdForSelected: isSelectedWorkPlaying ? (playingTrackId ?? null) : null,
    handleOpenWorkPage,
  };
}
