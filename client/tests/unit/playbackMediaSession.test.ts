import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bindMediaSession } from "../../src/entities/player/model/playbackMediaSession";
import { currentEntry } from "../../src/entities/player/model/queue";
import { createTestPlaybackService, startPlayback } from "../helpers/playbackService";
import { queueWork, trackId } from "../helpers/playQueueFixtures";

function fakeMediaSession(unsupported: MediaSessionAction[] = []) {
  const handlers = new Map<MediaSessionAction, MediaSessionActionHandler | null>();
  const session = {
    metadata: null as { init: MediaMetadataInit } | null,
    playbackState: "none" as MediaSessionPlaybackState,
    setActionHandler: (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      if (unsupported.includes(action)) throw new TypeError(`${action} is not supported`);
      handlers.set(action, handler);
    },
    setPositionState: vi.fn(),
  };
  const fire = (action: MediaSessionAction) => handlers.get(action)?.({ action });
  return { session: session as unknown as MediaSession, raw: session, handlers, fire };
}

beforeEach(() => {
  vi.stubGlobal(
    "MediaMetadata",
    class {
      constructor(readonly init: MediaMetadataInit) {}
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

async function setup(unsupported: MediaSessionAction[] = []) {
  const playback = createTestPlaybackService();
  const media = fakeMediaSession(unsupported);
  bindMediaSession(playback.service, media.session, (entry) => ({ title: entry.label.title }));
  await startPlayback(playback, [queueWork(1, 2)]);
  const cursor = () => {
    const entry = currentEntry(playback.service.getState().queue);
    return entry?.kind === "track" ? entry.trackId : null;
  };
  return { ...playback, ...media, cursor };
}

describe("MediaSession", () => {
  it("次へはキューの次の項目へ移り、最後の項目では無効になる", async () => {
    const { fire, handlers, cursor, raw } = await setup();
    expect(raw.playbackState).toBe("playing");

    fire("nexttrack");

    expect(cursor()).toBe(trackId(1, 1));
    expect(handlers.get("nexttrack")).toBeNull();
  });

  it("前へは先頭の項目でも効き、3秒を過ぎていれば頭へ戻り、3秒以内なら前の項目へ移る", async () => {
    const { fire, handlers, cursor, engine, service } = await setup();
    expect(handlers.get("previoustrack")).toBeTypeOf("function");
    fire("nexttrack");
    engine().callbacks.onReady();
    engine().callbacks.onPlay();

    engine().currentTime = 8;
    fire("previoustrack");
    expect(cursor()).toBe(trackId(1, 1));
    expect(service.getState().positionSec).toBe(0);

    engine().currentTime = 1;
    fire("previoustrack");
    expect(cursor()).toBe(trackId(1, 0));
  });

  it("曲が変わるとメタデータを差し替える", async () => {
    const { fire, raw } = await setup();
    expect(raw.metadata?.init.title).toBe("w1-t0");

    fire("nexttrack");

    expect(raw.metadata?.init.title).toBe("w1-t1");
  });

  it("位置は長さ・位置・速度で知らせ、シークで飛んだら知らせ直す", async () => {
    const { raw, engine, service } = await setup();
    engine().callbacks.onTimeUpdate(1);
    raw.setPositionState.mockClear();

    engine().callbacks.onTimeUpdate(1.5);
    expect(raw.setPositionState).not.toHaveBeenCalled();

    service.seek(6);
    expect(raw.setPositionState).toHaveBeenLastCalledWith({
      duration: 10,
      position: 6,
      playbackRate: 1,
    });
  });

  it("止めると none に戻り、対応していない action があっても束縛できる", async () => {
    const { raw, service, handlers } = await setup(["seekto"]);
    expect(handlers.has("seekto")).toBe(false);

    service.stop();

    expect(raw.playbackState).toBe("none");
    expect(raw.metadata).toBeNull();
    expect(handlers.get("play")).toBeNull();
  });
});
