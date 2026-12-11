import type { QueryClient } from "@tanstack/react-query";
import type { createStore } from "jotai";
import { WORK_QUERY_KEYS } from "../../../src/entities/work/queryKeys";
import { buildWork } from "../../helpers/builders";
import type { Work } from "@mimimilli/shared";
import {
  PLAYER_CORE_INITIAL,
  playerCoreAtom,
  type PlayerCoreState,
} from "../../../src/entities/player/model/atoms";
import { selectNowPlaying } from "../../../src/entities/player/model/nowPlaying";
import type { PlayingTrack } from "../../../src/entities/player/model/playerCoreState";

/** 作品 workId の n 番目のトラックを再生中の項目 */
export function playingTrack(
  workId = "work-1",
  n = 1,
  overrides: Partial<PlayingTrack> = {},
): PlayingTrack {
  return {
    workId,
    trackId: `track-${n}`,
    title: `Track ${n}`,
    workTitle: workId,
    coverVersion: null,
    file: `audio/track-${n}.wav`,
    canNext: true,
    ...overrides,
  };
}

/** 再生中の作品の詳細をキャッシュへ入れ、表示のために取りに行かせない */
export function seedPlayingWork(queryClient: QueryClient, workId = "work-1", title = "Work 1") {
  queryClient.setQueryData(WORK_QUERY_KEYS.detail(workId), buildWork({ id: workId, title }));
  return queryClient;
}

/** 詳細キャッシュに work があるときの「いま再生中」 */
export function nowPlayingOf(track: PlayingTrack | null, work?: Work | null) {
  return selectNowPlaying(track, work);
}

/** playingWorkId/isPlaybackActiveはplayerCoreAtomからの派生atomのため、
 *  テストで再生中状態を作るにはこのatomごと書き換える。 */
export function setPlayingWork(
  store: ReturnType<typeof createStore>,
  workId: string,
  overrides: Partial<PlayerCoreState> = {},
) {
  store.set(playerCoreAtom, {
    ...PLAYER_CORE_INITIAL,
    currentTrack: playingTrack(workId),
    isPlaying: true,
    ...overrides,
  });
}
