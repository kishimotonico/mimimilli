import { currentEntry } from "./queue";
import { selectNavigation } from "./nowPlaying";
import { durationOf, isActiveStatus, loadedSlotOf, type PlaybackState } from "./playbackMachine";
import type { PlaybackService } from "./playbackService";
import { playingTrackOf } from "./playerCoreProjection";
import type { PlayingTrack } from "./playerCoreState";

const DEFAULT_SEEK_OFFSET_SEC = 10;
/** 再生の進みと見なす位置の変化。これを超える飛びはシークとして位置を知らせ直す */
const POSITION_JUMP_SEC = 1.5;

export type DescribeEntry = (playing: PlayingTrack) => MediaMetadataInit;

const ACTIONS: readonly MediaSessionAction[] = [
  "play",
  "pause",
  "previoustrack",
  "nexttrack",
  "seekbackward",
  "seekforward",
  "seekto",
];

function trySetActionHandler(
  mediaSession: MediaSession,
  action: MediaSessionAction,
  handler: MediaSessionActionHandler | null,
) {
  try {
    mediaSession.setActionHandler(action, handler);
  } catch {
    // ブラウザが個別の action に未対応なら、その action だけ無効にする
  }
}

function metadataKey(state: PlaybackState): string | null {
  const entry = currentEntry(state.queue);
  if (!entry) return null;
  return `${entry.id}\u0000${loadedSlotOf(state)?.track.title ?? ""}`;
}

/** MediaSession を再生サービスの聞き手にする。戻り値で外す */
export function bindMediaSession(
  service: PlaybackService,
  mediaSession: MediaSession,
  describe: DescribeEntry,
  /** 作品の表示が変わりうる間、refresh を呼ぶ。戻り値で外す */
  watchDescription?: (workId: string, refresh: () => void) => () => void,
): () => void {
  let handlers: { active: boolean; hasNext: boolean } | null = null;
  let watchedWorkId: string | null = null;
  let unwatchDescription: (() => void) | null = null;

  const updateHandlers = (state: PlaybackState) => {
    const { canPrev: active, canNext: hasNext } = selectNavigation(state);
    if (handlers?.active === active && handlers.hasNext === hasNext) return;
    handlers = { active, hasNext };
    const when = (enabled: boolean, handler: MediaSessionActionHandler) =>
      enabled ? handler : null;
    trySetActionHandler(
      mediaSession,
      "play",
      when(active, () => service.play()),
    );
    trySetActionHandler(
      mediaSession,
      "pause",
      when(active, () => service.pause()),
    );
    trySetActionHandler(
      mediaSession,
      "previoustrack",
      when(active, () => service.previous()),
    );
    trySetActionHandler(
      mediaSession,
      "nexttrack",
      when(hasNext, () => service.next()),
    );
    trySetActionHandler(
      mediaSession,
      "seekbackward",
      when(active, (details) =>
        service.seekRelative(-(details.seekOffset ?? DEFAULT_SEEK_OFFSET_SEC)),
      ),
    );
    trySetActionHandler(
      mediaSession,
      "seekforward",
      when(active, (details) =>
        service.seekRelative(details.seekOffset ?? DEFAULT_SEEK_OFFSET_SEC),
      ),
    );
    trySetActionHandler(
      mediaSession,
      "seekto",
      when(active, (details) => {
        if (details.seekTime !== undefined) service.seek(details.seekTime);
      }),
    );
  };

  const updatePosition = (state: PlaybackState) => {
    const duration = durationOf(state);
    const rate = state.settings.playbackRate;
    if (duration === null || !Number.isFinite(duration) || duration <= 0 || rate <= 0) {
      mediaSession.setPositionState();
      return;
    }
    mediaSession.setPositionState({
      duration,
      position: Math.max(0, Math.min(state.positionSec, duration)),
      playbackRate: rate,
    });
  };

  const refresh = () => {
    const playing = playingTrackOf(service.getState());
    mediaSession.metadata = playing ? new MediaMetadata(describe(playing)) : null;
  };

  const apply = (state: PlaybackState, previous: PlaybackState | null) => {
    updateHandlers(state);
    const key = metadataKey(state);
    if (previous === null || key !== metadataKey(previous)) {
      const playing = playingTrackOf(state);
      mediaSession.metadata = playing ? new MediaMetadata(describe(playing)) : null;
      const workId = playing?.workId ?? null;
      if (workId !== watchedWorkId) {
        unwatchDescription?.();
        watchedWorkId = workId;
        unwatchDescription = workId && watchDescription ? watchDescription(workId, refresh) : null;
      }
    }
    if (previous === null || state.status !== previous.status) {
      mediaSession.playbackState =
        state.queue.cursorId === null
          ? "none"
          : isActiveStatus(state.status)
            ? "playing"
            : "paused";
    }
    const expected = previous?.positionSec ?? 0;
    if (
      previous === null ||
      state.status !== previous.status ||
      state.slot !== previous.slot ||
      state.settings.playbackRate !== previous.settings.playbackRate ||
      Math.abs(state.positionSec - expected) > POSITION_JUMP_SEC
    ) {
      updatePosition(state);
    }
  };

  apply(service.getState(), null);
  const unsubscribe = service.subscribe((state, previous) => apply(state, previous));
  return () => {
    unsubscribe();
    unwatchDescription?.();
    for (const action of ACTIONS) trySetActionHandler(mediaSession, action, null);
    mediaSession.metadata = null;
    mediaSession.playbackState = "none";
    mediaSession.setPositionState();
  };
}
