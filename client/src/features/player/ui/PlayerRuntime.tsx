import { useAtomValue } from "jotai";
import { useGlobalShortcuts } from "../model/useGlobalShortcuts";
import { usePlaybackToasts } from "../model/usePlaybackToasts";
import { playerIsActiveAtom } from "../../../entities/player/model/atoms";
import { usePlaybackService } from "../../../entities/player/model/PlaybackServiceProvider";

/** 再生のショートカットと、再生の出来事のトースト */
export default function PlayerRuntime() {
  const isActive = useAtomValue(playerIsActiveAtom);
  const playback = usePlaybackService();
  usePlaybackToasts(playback);

  useGlobalShortcuts({
    onTogglePlay: playback.togglePlay,
    onSeekRelative: playback.seekRelative,
    isActive,
  });

  return null;
}
