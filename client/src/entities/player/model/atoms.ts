// player の表示用 Jotai atoms。再生サービスの状態を app 層の写し（bindPlayerAtoms）が書く。
//
//   - playerCoreAtom: 位置を除く表示の状態。意味が同じなら参照を保つので、位置の更新では変わらない
//   - 派生 atom: TopBar など一部の値だけ必要な購読者向け
//   - playerCurrentTimeAtom / playerDurationAtom: 位置の更新ごとに変わる。usePlaybackProgress 経由で
//     シークと再生オプションの時刻の leaf だけが購読する

import { atom } from "jotai";
import { isPlayerActive, PLAYER_CORE_INITIAL, type PlayerCoreState } from "./playerCoreState";
import { PLAYER_QUEUE_INITIAL, type PlayerQueueState } from "./playerQueueProjection";

export { PLAYER_CORE_INITIAL, type PlayerCoreState } from "./playerCoreState";

export const playerCoreAtom = atom<PlayerCoreState>(PLAYER_CORE_INITIAL);

/** キューの一覧。列・現在位置・準備の結果が変わったときだけ変わる */
export const playerQueueAtom = atom<PlayerQueueState>(PLAYER_QUEUE_INITIAL);

export const playerIsActiveAtom = atom((get) => isPlayerActive(get(playerCoreAtom)));

export const playerIsPlayingOrLoadingAtom = atom((get) => get(playerCoreAtom).isPlaying);

export const playerStatusAtom = atom((get) => get(playerCoreAtom).status);

export const playingWorkIdAtom = atom((get) => get(playerCoreAtom).currentTrack?.workId ?? null);

export const playingTrackIdAtom = atom((get) => get(playerCoreAtom).currentTrack?.trackId ?? null);

export const playingTrackTitleAtom = atom((get) => get(playerCoreAtom).currentTrack?.title);

export const playingFsPathAtom = atom((get) => {
  const state = get(playerCoreAtom);
  return state.isFilePlayback ? (state.currentTrack?.file ?? null) : null;
});

export const playingTrackRelPathAtom = atom((get) => {
  const state = get(playerCoreAtom);
  return state.isFilePlayback ? null : (state.currentTrack?.file ?? null);
});

/** トラック相対の再生位置（秒） */
export const playerCurrentTimeAtom = atom(0);

/** 今のトラックの長さ（秒）。未知は null */
export const playerDurationAtom = atom<number | null>(null);
