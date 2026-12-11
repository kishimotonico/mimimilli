import { resolveEntry } from "./entryResolution";
import { selectNavigation } from "./nowPlaying";
import type { PlaybackSettings } from "./playbackSettings";
import {
  NO_AB,
  errorOf,
  isActiveStatus,
  loadedOf,
  nextEntry,
  statusOf,
  type PlaybackError,
  type PlaybackState,
} from "./playbackState";
import type { PlayerCoreState, PlayingTrack } from "./playerCoreState";
import { currentEntry } from "./queue";

export function playingTrackOf(state: PlaybackState): PlayingTrack | null {
  const entry = currentEntry(state.queue);
  if (!entry) return null;
  const loaded = loadedOf(state.phase);
  const resolved = resolveEntry(entry, state.preparations.works);
  const track =
    loaded?.track.entry.id === entry.id
      ? loaded.track
      : resolved.kind === "ready"
        ? resolved.track
        : null;
  const { canNext } = selectNavigation(state);
  return entry.kind === "file"
    ? {
        workId: null,
        trackId: null,
        title: entry.label.title,
        workTitle: "ファイル",
        coverVersion: null,
        file: entry.path,
        canNext,
      }
    : {
        workId: entry.workId,
        trackId: entry.trackId,
        title: track?.title ?? entry.label.title,
        workTitle: entry.label.workTitle,
        coverVersion: entry.label.coverVersion,
        file: track?.media.file ?? null,
        canNext,
      };
}

function nextWorkIdOf(state: PlaybackState): string | null {
  const next = nextEntry(state);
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
    a.coverVersion === b.coverVersion &&
    a.file === b.file &&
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
 * 再生サービスの状態と設定を、表示の atom へ写す形にする。前回と同じ意味なら previous をそのまま返し、
 * 位置だけの更新で購読者を描き直さない。詳細キャッシュには依らない
 */
export function projectPlayerCore(
  state: PlaybackState,
  settings: PlaybackSettings,
  previous: PlayerCoreState,
): PlayerCoreState {
  const currentTrack = playingTrackOf(state);
  const isFilePlayback = currentEntry(state.queue)?.kind === "file";
  const ab = loadedOf(state.phase)?.abRepeat ?? NO_AB;
  const status = statusOf(state.phase);
  const error = errorOf(state.phase);
  const next: PlayerCoreState = {
    isPlaying: isActiveStatus(status),
    status,
    isFilePlayback,
    currentTrack: samePlayingTrack(previous.currentTrack, currentTrack)
      ? previous.currentTrack
      : currentTrack,
    nextWorkId: nextWorkIdOf(state),
    volume: settings.volume,
    repeat: state.queue.repeat,
    playbackRate: settings.playbackRate,
    channelSwap: settings.channelSwap,
    abRepeat: ab.a === previous.abRepeat.a && ab.b === previous.abRepeat.b ? previous.abRepeat : ab,
    playbackError: samePlaybackError(previous.playbackError, error)
      ? previous.playbackError
      : error,
  };
  const keys = Object.keys(next) as (keyof PlayerCoreState)[];
  return keys.every((key) => Object.is(next[key], previous[key])) ? previous : next;
}
