import type { createStore } from "jotai";
import {
  PLAYER_CORE_INITIAL,
  playerCoreAtom,
  type PlayerCoreState,
} from "../../../src/entities/player/model/atoms";
import type { PlayingTrack } from "../../../src/entities/player/model/playerCoreState";
import { buildWorkListItem } from "../../helpers/builders";

/** 作品 workId の n 番目のトラックを再生中の項目 */
export function playingTrack(workId = "work-1", n = 1): PlayingTrack {
  return { workId, trackId: `track-${n}`, title: `Track ${n}`, file: `audio/track-${n}.wav` };
}

/** playingWorkId/isPlaybackActiveはplayerCoreAtomからの派生atomのため、
 *  テストで再生中状態を作るにはこのatomごと書き換える。 */
export function setPlayingWork(
  store: ReturnType<typeof createStore>,
  workId: string,
  overrides: Partial<PlayerCoreState> = {},
) {
  const work = buildWorkListItem({ id: workId, title: workId, totalDurationSec: 0 });
  store.set(playerCoreAtom, {
    ...PLAYER_CORE_INITIAL,
    currentWork: work,
    currentTrack: playingTrack(workId),
    isPlaying: true,
    ...overrides,
  });
}
