import { z } from "zod";
import { DEFAULT_PLAYBACK_SETTINGS, type PlaybackSettings } from "./playbackMachine";
import type { PlaybackService } from "./playbackService";

export const PLAYER_PLAYBACK_PREFS_KEY = "mimimilli:playerPlaybackPrefs";

const playerPlaybackPrefsSchema = z.object({
  volume: z.number().finite().min(0).max(100).catch(DEFAULT_PLAYBACK_SETTINGS.volume),
  playbackRate: z.number().finite().positive().catch(DEFAULT_PLAYBACK_SETTINGS.playbackRate),
  channelSwap: z.boolean().catch(DEFAULT_PLAYBACK_SETTINGS.channelSwap),
});

export type PlayerPlaybackStorage = Pick<Storage, "getItem" | "setItem">;

export function parsePlayerPlaybackPrefs(value: unknown): PlaybackSettings {
  const parsed = playerPlaybackPrefsSchema.safeParse(value);
  return parsed.success ? parsed.data : DEFAULT_PLAYBACK_SETTINGS;
}

export function loadPlayerPlaybackPrefs(
  storage: PlayerPlaybackStorage = localStorage,
): PlaybackSettings {
  const raw = storage.getItem(PLAYER_PLAYBACK_PREFS_KEY);
  if (raw === null) return DEFAULT_PLAYBACK_SETTINGS;
  return parsePlayerPlaybackPrefs(JSON.parse(raw));
}

export function savePlayerPlaybackPrefs(
  prefs: PlaybackSettings,
  storage: PlayerPlaybackStorage = localStorage,
): void {
  storage.setItem(PLAYER_PLAYBACK_PREFS_KEY, JSON.stringify(prefs));
}

/** 音量・速度・左右の入れ替えが変わるたびに保存する。戻り値で止める */
export function persistPlaybackPrefsOnChange(
  service: PlaybackService,
  storage: PlayerPlaybackStorage = localStorage,
): () => void {
  return service.subscribe((state, previous) => {
    if (state.settings !== previous.settings) savePlayerPlaybackPrefs(state.settings, storage);
  });
}
