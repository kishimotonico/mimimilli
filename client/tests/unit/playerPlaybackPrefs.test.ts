import { describe, expect, it } from "vitest";
import { DEFAULT_PLAYBACK_SETTINGS } from "../../src/entities/player/model/playbackSettings";
import {
  PLAYER_PLAYBACK_PREFS_KEY,
  loadPlayerPlaybackPrefs,
  parsePlayerPlaybackPrefs,
  persistPlaybackPrefsOnChange,
  savePlayerPlaybackPrefs,
  type PlayerPlaybackStorage,
} from "../../src/entities/player/model/playerPlaybackPrefs";
import { createTestPlaybackService } from "../helpers/playbackService";

function memoryStorage(initial: Record<string, string> = {}): PlayerPlaybackStorage & {
  data: Map<string, string>;
} {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

describe("parsePlayerPlaybackPrefs", () => {
  it("欠損・非オブジェクトは既定値にする", () => {
    expect(parsePlayerPlaybackPrefs(undefined)).toEqual(DEFAULT_PLAYBACK_SETTINGS);
    expect(parsePlayerPlaybackPrefs("loud")).toEqual(DEFAULT_PLAYBACK_SETTINGS);
  });

  it("不正なフィールドだけ既定値に戻し、正当な値は残す。ループは持たない", () => {
    expect(
      parsePlayerPlaybackPrefs({ volume: 200, loop: true, playbackRate: 1.25, channelSwap: "yes" }),
    ).toEqual({
      volume: DEFAULT_PLAYBACK_SETTINGS.volume,
      playbackRate: 1.25,
      channelSwap: DEFAULT_PLAYBACK_SETTINGS.channelSwap,
    });
  });
});

describe("load/savePlayerPlaybackPrefs", () => {
  it("保存した音量・再生速度・L/R入替を復元する", () => {
    const storage = memoryStorage();
    const prefs = { volume: 40, playbackRate: 1.5, channelSwap: true };
    savePlayerPlaybackPrefs(prefs, storage);
    expect(loadPlayerPlaybackPrefs(storage)).toEqual(prefs);
  });
});

describe("persistPlaybackPrefsOnChange", () => {
  it("再生パラメータの変更だけを保存する", () => {
    const storage = memoryStorage();
    const { service } = createTestPlaybackService();
    persistPlaybackPrefsOnChange(service, storage);

    service.setRepeat("queue");
    expect(storage.getItem(PLAYER_PLAYBACK_PREFS_KEY)).toBeNull();

    service.setVolume(20);
    expect(loadPlayerPlaybackPrefs(storage)).toEqual({ ...DEFAULT_PLAYBACK_SETTINGS, volume: 20 });
  });
});
