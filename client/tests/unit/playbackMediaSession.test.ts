import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bindMediaSession } from "../../src/entities/player/model/playbackMediaSession";
import { currentEntry } from "../../src/entities/player/model/queue";
import { createTestPlaybackService } from "../helpers/playbackService";
import { queueWork, wholeEntries } from "../helpers/playQueueFixtures";

function fakeMediaSession() {
  const handlers = new Map<MediaSessionAction, MediaSessionActionHandler | null>();
  const session = {
    metadata: null as MediaMetadata | null,
    playbackState: "none" as MediaSessionPlaybackState,
    setActionHandler: (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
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

function setup() {
  const playback = createTestPlaybackService();
  const media = fakeMediaSession();
  bindMediaSession(playback.service, media.session, (entry) => ({ title: entry.label.title }));
  playback.service.dispatch({
    type: "replace",
    entries: wholeEntries(1, 2),
    cursorId: "w1t0",
    works: [queueWork(1, 2)],
  });
  playback.engine().callbacks.onReady();
  playback.engine().callbacks.onPlay();
  const cursor = () => currentEntry(playback.service.getState().queue)?.id;
  return { ...playback, ...media, cursor };
}

describe("MediaSession", () => {
  it("次へはキューの次の項目へ移り、最後の項目では無効になる", () => {
    const { fire, handlers, cursor, raw } = setup();
    expect(raw.playbackState).toBe("playing");

    fire("nexttrack");

    expect(cursor()).toBe("w1t1");
    expect(handlers.get("nexttrack")).toBeNull();
  });

  it("前へは3秒を過ぎていれば頭へ戻り、3秒以内なら前の項目へ移る", () => {
    const { fire, cursor, engine, service } = setup();
    fire("nexttrack");
    engine().callbacks.onReady();
    engine().callbacks.onPlay();

    engine().currentTime = 8;
    fire("previoustrack");
    expect(cursor()).toBe("w1t1");
    expect(service.getState().positionSec).toBe(0);

    engine().currentTime = 1;
    fire("previoustrack");
    expect(cursor()).toBe("w1t0");
  });

  it("曲が変わるとメタデータを差し替える", () => {
    const { fire, raw } = setup();
    expect((raw.metadata as unknown as { init: MediaMetadataInit }).init.title).toBe("w1-t0");

    fire("nexttrack");

    expect((raw.metadata as unknown as { init: MediaMetadataInit }).init.title).toBe("w1-t1");
  });
});
