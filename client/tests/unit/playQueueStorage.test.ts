import { afterEach, describe, expect, it, vi } from "vitest";
import type { PlaybackEvent } from "../../src/entities/player/model/playbackMachine";
import { durationOf, statusOf } from "../../src/entities/player/model/playbackState";
import {
  PLAY_QUEUE_LIST_KEY,
  PLAY_QUEUE_POSITION_KEY,
  loadPlayQueue,
  persistPlayQueueOnChange,
  savePlayQueueList,
  savePlayQueuePosition,
  type PlayQueueStorage,
} from "../../src/entities/player/model/playQueueStorage";
import { createTestPlaybackService, enqueueWork, startPlayback } from "../helpers/playbackService";
import { queueWork, singleEntry, wholeEntries } from "../helpers/playQueueFixtures";

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  const storage: PlayQueueStorage & { data: Map<string, string>; writes: string[] } = {
    data,
    writes: [],
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      storage.writes.push(key);
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
  return storage;
}

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

afterEach(() => {
  vi.useRealTimers();
});

describe("loadPlayQueue", () => {
  it("保存した列・リピート・位置を読み戻す", () => {
    const storage = memoryStorage();
    const entries = [...wholeEntries(1, 2), singleEntry(2, 0)];
    savePlayQueueList({ entries, cursorId: "w1t1", repeat: "queue" }, storage);
    savePlayQueuePosition("w1t1", 12.5, 1000, storage);
    expect(loadPlayQueue(storage)).toEqual({
      queue: { entries, cursorId: "w1t1", repeat: "queue" },
      positionSec: 12.5,
    });
  });

  it("何も無ければ null で、キーも作らない", () => {
    const storage = memoryStorage();
    expect(loadPlayQueue(storage)).toBeNull();
    expect(storage.writes).toEqual([]);
  });

  it.each([
    ["壊れた JSON", "{not json", JSON.stringify({ cursorId: "w1t0", positionSec: 1, savedAt: 1 })],
    [
      "版の違う列",
      JSON.stringify({ version: 2, entries: wholeEntries(1, 1), repeat: "off" }),
      JSON.stringify({ cursorId: "w1t0", positionSec: 1, savedAt: 1 }),
    ],
    [
      "項目の形が違う",
      JSON.stringify({ version: 1, entries: [{ id: "x", kind: "track" }], repeat: "off" }),
      JSON.stringify({ cursorId: "w1t0", positionSec: 1, savedAt: 1 }),
    ],
    [
      "位置の形が違う",
      JSON.stringify({ version: 1, entries: wholeEntries(1, 1), repeat: "off" }),
      JSON.stringify({ cursorId: "w1t0", positionSec: -1, savedAt: 1 }),
    ],
    [
      "位置が無い",
      JSON.stringify({ version: 1, entries: wholeEntries(1, 1), repeat: "off" }),
      "[]",
    ],
  ])("%s は両キーを捨てて null", (_name, list, position) => {
    const storage = memoryStorage({
      [PLAY_QUEUE_LIST_KEY]: list,
      [PLAY_QUEUE_POSITION_KEY]: position,
    });
    expect(loadPlayQueue(storage)).toBeNull();
    expect(storage.data.size).toBe(0);
  });

  it("片方のキーしか無いときも両キーを捨てる", () => {
    const listOnly = memoryStorage();
    savePlayQueueList({ entries: wholeEntries(1, 1), cursorId: "w1t0", repeat: "off" }, listOnly);
    expect(loadPlayQueue(listOnly)).toBeNull();
    expect(listOnly.data.size).toBe(0);

    const positionOnly = memoryStorage();
    savePlayQueuePosition("w1t0", 1, 1, positionOnly);
    expect(loadPlayQueue(positionOnly)).toBeNull();
    expect(positionOnly.data.size).toBe(0);
  });

  it("空の列は復元しない", () => {
    const storage = memoryStorage();
    savePlayQueueList({ entries: [], cursorId: null, repeat: "off" }, storage);
    expect(loadPlayQueue(storage)).toBeNull();
    expect(storage.data.size).toBe(0);
  });
});

describe("persistPlayQueueOnChange", () => {
  async function playing() {
    const playback = createTestPlaybackService();
    const storage = memoryStorage();
    await startPlayback(playback, [queueWork(1, 2)]);
    let clock = 100_000;
    const stop = persistPlayQueueOnChange(playback.service, storage, () => clock);
    return {
      ...playback,
      storage,
      stop,
      advance: (ms: number) => {
        clock += ms;
      },
    };
  }

  const keyWrites = (storage: ReturnType<typeof memoryStorage>, key: string) =>
    storage.writes.filter((written) => written === key).length;

  it("列が変わったときだけ列を書き、位置が進むだけでは書かない", async () => {
    const playback = await playing();
    const { service, engine, storage } = playback;
    engine().callbacks.onTimeUpdate(3);
    expect(keyWrites(storage, PLAY_QUEUE_LIST_KEY)).toBe(0);
    await enqueueWork(playback, queueWork(2, 1));
    expect(keyWrites(storage, PLAY_QUEUE_LIST_KEY)).toBe(1);
    service.setRepeat("queue");
    expect(keyWrites(storage, PLAY_QUEUE_LIST_KEY)).toBe(2);
    engine().callbacks.onTimeUpdate(4);
    expect(keyWrites(storage, PLAY_QUEUE_LIST_KEY)).toBe(2);
  });

  it("再生中の秒は5秒ごとに間引き、一時停止・項目の移動では即座に書く", async () => {
    vi.useFakeTimers();
    const { service, engine, storage, advance } = await playing();
    const position = () => JSON.parse(storage.data.get(PLAY_QUEUE_POSITION_KEY) ?? "null");

    engine().callbacks.onTimeUpdate(1);
    expect(position()).toMatchObject({ positionSec: 1 });
    advance(1000);
    engine().callbacks.onTimeUpdate(2);
    engine().callbacks.onTimeUpdate(3);
    expect(position()).toMatchObject({ positionSec: 1 });
    advance(4000);
    vi.advanceTimersByTime(4000);
    expect(position()).toMatchObject({ positionSec: 3 });

    advance(1000);
    engine().callbacks.onTimeUpdate(4);
    const first = service.getState().queue.cursorId;
    service.pause();
    engine().callbacks.onPause();
    expect(position()).toMatchObject({ positionSec: 4, cursorId: first });

    service.next();
    expect(position()).toMatchObject({ positionSec: 0 });
    expect(position().cursorId).not.toBe(first);
  });

  it("pagehide の flush では engine の位置を取り込んで書く", async () => {
    const { service, engine, storage, advance } = await playing();
    engine().callbacks.onTimeUpdate(1);
    advance(1000);
    engine().currentTime = 7;
    service.flush("pagehide");
    expect(JSON.parse(storage.data.get(PLAY_QUEUE_POSITION_KEY)!)).toMatchObject({
      positionSec: 7,
    });
  });

  it("列が空になったら両キーを消す", async () => {
    const playback = await playing();
    const { service, engine, storage } = playback;
    engine().callbacks.onTimeUpdate(1);
    await enqueueWork(playback, queueWork(2, 1));
    expect(storage.data.size).toBe(2);
    service.stop();
    service.remove(service.getState().queue.entries.map((entry) => entry.id));
    expect(storage.data.size).toBe(0);
  });

  it("止めたあとは書かない", async () => {
    const playback = await playing();
    const { engine, storage, stop } = playback;
    stop();
    await enqueueWork(playback, queueWork(2, 1));
    engine().callbacks.onTimeUpdate(9);
    expect(storage.writes).toEqual([]);
  });

  it("最後まで聴き終えたキューは、秒を0にして保存する", async () => {
    const { service, engine, storage } = await playing();
    engine().callbacks.onTimeUpdate(9);
    engine().callbacks.onEnded();
    service.next();
    engine().callbacks.onEnded();
    expect(statusOf(service.getState().phase)).toBe("ended");
    expect(JSON.parse(storage.data.get(PLAY_QUEUE_POSITION_KEY)!)).toMatchObject({
      cursorId: service.getState().queue.cursorId,
      positionSec: 0,
    });
  });
});

describe("復元", () => {
  const queue = { entries: wholeEntries(1, 2), cursorId: "w1t1", repeat: "off" as const };

  it("一時停止で待ち、現在の作品だけ準備して、続きから・最後に再生・聴了のどれも出さない", async () => {
    const playback = createTestPlaybackService();
    const { service, prepareWork } = playback;
    prepareWork.mockImplementation(() => Promise.resolve(queueWork(1, 2)));
    const events: PlaybackEvent[] = [];
    service.subscribeEvents((event) => events.push(event));
    service.restore(queue, 12);
    expect(service.getState()).toMatchObject({ phase: { kind: "parked" }, positionSec: 12 });
    expect(service.getState().queue.cursorId).toBe("w1t1");
    expect(prepareWork.mock.calls).toEqual([["work-1"]]);
    await settle();
    expect(service.getState()).toMatchObject({ phase: { kind: "parked" }, positionSec: 12 });
    expect(durationOf(service.getState())).toBe(10);
    expect(events.map((event) => event.type)).toEqual(["queueChanged"]);
    expect(() => playback.engine()).toThrow();
  });

  it("準備が通信エラーなら待ったままで、再生を押すと頼み直す", async () => {
    const playback = createTestPlaybackService();
    const { service, prepareWork } = playback;
    service.restore(queue, 12);
    await settle();
    expect(service.getState()).toMatchObject({ phase: { kind: "parked" }, positionSec: 12 });
    expect(durationOf(service.getState())).toBeNull();
    prepareWork.mockImplementation(() => Promise.resolve(queueWork(1, 2)));
    service.play();
    await settle();
    expect(prepareWork).toHaveBeenCalledTimes(2);
    expect(playback.engine().loads[0]).toMatchObject({ pendingSeekSec: 12 });
  });

  it("cursor が列に無ければ先頭に正す", () => {
    const { service } = createTestPlaybackService();
    service.restore({ ...queue, cursorId: "gone" }, 3);
    expect(service.getState().queue.cursorId).toBe("w1t0");
    expect(service.getState().positionSec).toBe(0);
  });

  it("再生を押すと今の作品を準備して、保存した秒から鳴る", async () => {
    const playback = createTestPlaybackService();
    playback.prepareWork.mockImplementation(() => Promise.resolve(queueWork(1, 2)));
    playback.service.restore(queue, 12);
    playback.service.play();
    await settle();
    expect(playback.prepareWork).toHaveBeenCalledWith("work-1");
    expect(playback.engine().loads).toEqual([
      { url: "work:t1.wav", pendingSeekSec: 12, autoplay: true },
    ]);
  });

  it("登録解除した作品の項目は自動では消えず、順が来たら飛ばされる", async () => {
    const playback = createTestPlaybackService({
      classifyPrepareError: () => ({ reason: "unavailable", message: "gone" }),
    });
    const second = queueWork(2, 1);
    playback.prepareWork.mockImplementation((workId) =>
      workId === "work-2" ? Promise.resolve(second) : Promise.reject(new Error("404")),
    );
    const entries = [...wholeEntries(1, 1), ...wholeEntries(2, 1)];
    playback.service.restore({ entries, cursorId: "w1t0", repeat: "off" }, 0);
    playback.service.play();
    await settle();
    const state = playback.service.getState();
    expect(state.queue.entries).toEqual(entries);
    expect(state.queue.cursorId).toBe("w2t0");
  });
});
