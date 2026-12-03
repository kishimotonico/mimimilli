import type { createStore } from "jotai";
import {
  PLAYER_CORE_INITIAL,
  playerCoreAtom,
  type PlayerCoreState,
} from "../../../src/entities/player/model/atoms";
import { buildWorkListItem } from "../../helpers/builders";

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
    currentTrackIndex: 0,
    isPlaying: true,
    ...overrides,
  });
}
