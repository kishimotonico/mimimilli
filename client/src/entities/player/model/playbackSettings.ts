/** 音量・再生速度・左右の入れ替え。キューや再生の相とは関わらず、engine と保存へだけ流れる */
export interface PlaybackSettings {
  volume: number;
  playbackRate: number;
  channelSwap: boolean;
}

export const DEFAULT_PLAYBACK_SETTINGS: PlaybackSettings = {
  volume: 75,
  playbackRate: 1,
  channelSwap: false,
};

export type PlaybackSettingsListener = (
  settings: PlaybackSettings,
  previous: PlaybackSettings,
) => void;

export interface PlaybackSettingsStore {
  get: () => PlaybackSettings;
  /** 変わらなければ聞き手を呼ばない */
  update: (patch: Partial<PlaybackSettings>) => void;
  subscribe: (listener: PlaybackSettingsListener) => () => void;
}

/** run は聞き手1つずつを包む。1つが例外を出しても残りへ流すため */
export function createPlaybackSettingsStore(
  initial: PlaybackSettings,
  run: (call: () => void) => void,
): PlaybackSettingsStore {
  let settings = initial;
  const listeners = new Set<PlaybackSettingsListener>();
  return {
    get: () => settings,
    update(patch) {
      const next: PlaybackSettings = { ...settings, ...patch };
      next.volume = Math.max(0, Math.min(100, next.volume));
      if (
        next.volume === settings.volume &&
        next.playbackRate === settings.playbackRate &&
        next.channelSwap === settings.channelSwap
      ) {
        return;
      }
      const previous = settings;
      settings = next;
      for (const listener of listeners) run(() => listener(next, previous));
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
