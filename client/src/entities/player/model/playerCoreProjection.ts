import type { Work, WorkListItem } from "../../work/model";
import { resolveEntry } from "./entryResolution";
import {
  hasNextEntry,
  hasPreviousEntry,
  isActiveStatus,
  loadedSlotOf,
  type PlaybackError,
  type PlaybackState,
} from "./playbackMachine";
import type { PlayerCoreState, PlayingTrack } from "./playerCoreState";
import { currentEntry } from "./queue";

const NO_AB = { a: null, b: null };

function playingTrackOf(state: PlaybackState): PlayingTrack | null {
  const entry = currentEntry(state.queue);
  if (!entry) return null;
  const loaded = loadedSlotOf(state);
  const resolved = resolveEntry(entry, state.preparations);
  const track =
    loaded?.track.entry.id === entry.id
      ? loaded.track
      : resolved.kind === "ready"
        ? resolved.track
        : null;
  return entry.kind === "file"
    ? { workId: null, trackId: null, title: entry.label.title, file: entry.path }
    : {
        workId: entry.workId,
        trackId: entry.trackId,
        title: track?.title ?? entry.label.title,
        file: track?.media.file ?? null,
      };
}

function samePlayingTrack(a: PlayingTrack | null, b: PlayingTrack | null): boolean {
  if (a === b) return true;
  if (a === null || b === null) return false;
  return (
    a.workId === b.workId && a.trackId === b.trackId && a.title === b.title && a.file === b.file
  );
}

function samePlaybackError(a: PlaybackError | null, b: PlaybackError | null): boolean {
  if (a === b) return true;
  if (a === null || b === null || a.kind !== b.kind) return false;
  if (a.kind === "preparation" && b.kind === "preparation") return a.message === b.message;
  if (a.kind === "engine" && b.kind === "engine") {
    const x = a.error;
    const y = b.error;
    return (
      x.source === y.source && x.name === y.name && x.code === y.code && x.message === y.message
    );
  }
  return false;
}

/**
 * 再生サービスの状態を、表示の atom へ写す形にする。前回と同じ意味なら previous をそのまま返し、
 * 位置だけの更新で購読者を描き直さない。作品は workOf（詳細キャッシュ）から引く。
 */
export function projectPlayerCore(
  state: PlaybackState,
  workOf: (workId: string) => WorkListItem | Work | null,
  previous: PlayerCoreState,
): PlayerCoreState {
  const currentTrack = playingTrackOf(state);
  const isFilePlayback = currentEntry(state.queue)?.kind === "file";
  const currentWork = currentTrack?.workId ? workOf(currentTrack.workId) : null;
  const ab = loadedSlotOf(state)?.abRepeat ?? NO_AB;
  const next: PlayerCoreState = {
    isPlaying: isActiveStatus(state.status),
    status: state.status,
    currentWork,
    isFilePlayback,
    currentTrack: samePlayingTrack(previous.currentTrack, currentTrack)
      ? previous.currentTrack
      : currentTrack,
    hasPrevious: hasPreviousEntry(state),
    hasNext: hasNextEntry(state),
    volume: state.settings.volume,
    repeat: state.queue.repeat,
    playbackRate: state.settings.playbackRate,
    channelSwap: state.settings.channelSwap,
    abRepeat: ab.a === previous.abRepeat.a && ab.b === previous.abRepeat.b ? previous.abRepeat : ab,
    playbackError: samePlaybackError(previous.playbackError, state.error)
      ? previous.playbackError
      : state.error,
  };
  const keys = Object.keys(next) as (keyof PlayerCoreState)[];
  return keys.every((key) => Object.is(next[key], previous[key])) ? previous : next;
}
