import { resolveEntry } from "./entryResolution";
import { selectNavigation } from "./nowPlaying";
import {
  isActiveStatus,
  loadedSlotOf,
  type PlaybackError,
  type PlaybackState,
} from "./playbackMachine";
import type { PlayerCoreState, PlayingTrack } from "./playerCoreState";
import { currentEntry, entriesAfter, type Queue } from "./queue";

const NO_AB = { a: null, b: null };

export function playingTrackOf(state: PlaybackState): PlayingTrack | null {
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
  const { canPrev, canNext } = selectNavigation(state);
  return entry.kind === "file"
    ? {
        workId: null,
        trackId: null,
        title: entry.label.title,
        workTitle: "ファイル",
        file: entry.path,
        canPrev,
        canNext,
      }
    : {
        workId: entry.workId,
        trackId: entry.trackId,
        title: track?.title ?? entry.label.title,
        workTitle: entry.label.workTitle,
        file: track?.media.file ?? null,
        canPrev,
        canNext,
      };
}

function nextWorkIdOf(queue: Queue): string | null {
  if (queue.cursorId === null) return null;
  const next = entriesAfter(queue, queue.cursorId, queue.repeat === "queue")[0];
  return next?.kind === "track" ? next.workId : null;
}

function samePlayingTrack(a: PlayingTrack | null, b: PlayingTrack | null): boolean {
  if (a === b) return true;
  if (a === null || b === null) return false;
  return (
    a.workId === b.workId &&
    a.trackId === b.trackId &&
    a.title === b.title &&
    a.workTitle === b.workTitle &&
    a.file === b.file &&
    a.canPrev === b.canPrev &&
    a.canNext === b.canNext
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
 * 位置だけの更新で購読者を描き直さない。詳細キャッシュには依らない
 */
export function projectPlayerCore(
  state: PlaybackState,
  previous: PlayerCoreState,
): PlayerCoreState {
  const currentTrack = playingTrackOf(state);
  const isFilePlayback = currentEntry(state.queue)?.kind === "file";
  const ab = loadedSlotOf(state)?.abRepeat ?? NO_AB;
  const next: PlayerCoreState = {
    isPlaying: isActiveStatus(state.status),
    status: state.status,
    isFilePlayback,
    currentTrack: samePlayingTrack(previous.currentTrack, currentTrack)
      ? previous.currentTrack
      : currentTrack,
    nextWorkId: nextWorkIdOf(state.queue),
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
