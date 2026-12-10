import type { PlaybackError, PlaybackStatus } from "./playbackMachine";
import type { RepeatMode } from "./queue";

export type { PlaybackStatus } from "./playbackMachine";

export interface AbRepeatRange {
  a: number | null;
  b: number | null;
}

/** AB区間が実際に成立している（ループ発動条件）かを判定する。 */
export function isAbRepeatEstablished(
  abRepeat: AbRepeatRange,
): abRepeat is { a: number; b: number } {
  return abRepeat.a !== null && abRepeat.b !== null && abRepeat.a < abRepeat.b;
}

/** いま再生中の項目。作品のトラックなら workId・trackId を持つ。詳細キャッシュには依らない */
export interface PlayingTrack {
  workId: string | null;
  trackId: string | null;
  title: string;
  /** 項目の控え。ファイルは「ファイル」 */
  workTitle: string;
  /** 作品のトラックは作品フォルダーからの相対パス、ファイルはワークスペースのパス。読み込む前は null */
  file: string | null;
  canPrev: boolean;
  canNext: boolean;
}

export interface PlayerCoreState {
  isPlaying: boolean;
  status: PlaybackStatus;
  isFilePlayback: boolean;
  currentTrack: PlayingTrack | null;
  /** 次の項目の作品。詳細キャッシュに無ければ先に取りに行く */
  nextWorkId: string | null;
  volume: number;
  repeat: RepeatMode;
  playbackRate: number;
  channelSwap: boolean;
  abRepeat: AbRepeatRange;
  playbackError: PlaybackError | null;
}

/** キューに現在の項目があるか */
export function isPlayerActive(state: { currentTrack: PlayingTrack | null }): boolean {
  return state.currentTrack !== null;
}

export const PLAYER_CORE_INITIAL: PlayerCoreState = {
  isPlaying: false,
  status: "idle",
  isFilePlayback: false,
  currentTrack: null,
  nextWorkId: null,
  volume: 75,
  repeat: "off",
  playbackRate: 1,
  channelSwap: false,
  abRepeat: { a: null, b: null },
  playbackError: null,
};
