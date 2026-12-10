import type { Work, WorkListItem } from "../../work/model";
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

/** いま再生中の項目。作品のトラックなら workId・trackId を持つ */
export interface PlayingTrack {
  workId: string | null;
  trackId: string | null;
  title: string;
  /** 作品のトラックは作品フォルダーからの相対パス、ファイルはワークスペースのパス。読み込む前は null */
  file: string | null;
}

export interface PlayerCoreState {
  isPlaying: boolean;
  status: PlaybackStatus;
  currentWork: WorkListItem | Work | null;
  isFilePlayback: boolean;
  currentTrack: PlayingTrack | null;
  hasPrevious: boolean;
  hasNext: boolean;
  volume: number;
  repeat: RepeatMode;
  playbackRate: number;
  channelSwap: boolean;
  abRepeat: AbRepeatRange;
  playbackError: PlaybackError | null;
}

interface PlaybackSourceFields {
  currentWork: WorkListItem | Work | null;
  isFilePlayback: boolean;
}

type ResolvedPlaybackSource =
  | { isFilePlayback: true; currentWork: WorkListItem | Work | null }
  | { isFilePlayback: false; currentWork: WorkListItem | Work };

/** ファイル再生か、作品再生で currentWork が確定しているか（= 再生対象が成立しているか）。 */
export function hasResolvedPlaybackSource<T extends PlaybackSourceFields>(
  state: T,
): state is T & ResolvedPlaybackSource {
  return state.currentWork !== null || state.isFilePlayback;
}

/** キューに現在の項目があるか */
export function isPlayerActive(state: { currentTrack: PlayingTrack | null }): boolean {
  return state.currentTrack !== null;
}

export interface ActiveTrackView {
  workTitle: string;
  trackTitle: string;
}

export function selectActiveTrackView(state: {
  currentWork: WorkListItem | Work | null;
  isFilePlayback: boolean;
  currentTrack: PlayingTrack | null;
}): ActiveTrackView {
  return {
    workTitle: state.isFilePlayback ? "ファイル" : (state.currentWork?.title ?? ""),
    trackTitle: state.currentTrack?.title ?? "—",
  };
}

export const PLAYER_CORE_INITIAL: PlayerCoreState = {
  isPlaying: false,
  status: "idle",
  currentWork: null,
  isFilePlayback: false,
  currentTrack: null,
  hasPrevious: false,
  hasNext: false,
  volume: 75,
  repeat: "off",
  playbackRate: 1,
  channelSwap: false,
  abRepeat: { a: null, b: null },
  playbackError: null,
};
