import { describe, expect, it, vi } from "vitest";
import type { Work } from "@mimimilli/shared";
import type { PlaybackState } from "../../src/entities/player/model/playbackMachine";
import { createPlaybackRecorder } from "../../src/entities/player/model/playbackRecorder";
import { currentEntry } from "../../src/entities/player/model/queue";
import type { RecordWrite } from "../../src/entities/player/model/recordPolicy";
import { createTestPlaybackService } from "../helpers/playbackService";
import { queueWork, singleEntry, wholeEntries } from "../helpers/playQueueFixtures";

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

const cursorOf = (state: PlaybackState) => currentEntry(state.queue)?.id ?? null;

describe("再生サービス: 先回りの準備", () => {
  it("作品の境目より前に次の作品を準備し、境目では待たずに次を読み込む", async () => {
    const playback = createTestPlaybackService();
    const { service } = playback;
    playback.prepareWork.mockImplementation((workId) =>
      Promise.resolve(workId === "work-2" ? queueWork(2, 1) : queueWork(1, 2)),
    );
    service.dispatch({
      type: "replace",
      entries: [...wholeEntries(1, 2), ...wholeEntries(2, 1)],
      cursorId: "w1t0",
      works: [queueWork(1, 2)],
    });
    const engine = playback.engine();
    engine.callbacks.onReady();
    engine.callbacks.onPlay();
    expect(playback.prepareWork).not.toHaveBeenCalled();

    engine.callbacks.onEnded();
    expect(cursorOf(service.getState())).toBe("w1t1");
    expect(playback.prepareWork).toHaveBeenCalledExactlyOnceWith("work-2");
    await settle();

    engine.callbacks.onReady();
    engine.callbacks.onPlay();
    const loadsBefore = engine.loads.length;
    engine.callbacks.onEnded();

    expect(cursorOf(service.getState())).toBe("w2t0");
    expect(engine.loads).toHaveLength(loadsBefore + 1);
    expect(engine.loads.at(-1)?.autoplay).toBe(true);
    expect(playback.prepareWork).toHaveBeenCalledTimes(1);
  });

  it("準備した作品の詳細が変わったら準備を捨て、頼み直す", async () => {
    const playback = createTestPlaybackService();
    const { service } = playback;
    playback.prepareWork.mockImplementation(() => Promise.resolve(queueWork(2, 1)));
    service.dispatch({
      type: "replace",
      entries: [...wholeEntries(1, 1), ...wholeEntries(2, 1)],
      cursorId: "w1t0",
      works: [queueWork(1, 1)],
    });
    expect(playback.prepareWork).toHaveBeenCalledTimes(1);
    await settle();
    expect(service.getState().preparations["work-2"]).toBeDefined();

    service.dispatch({ type: "workChanged", workId: "work-2" });

    expect(playback.prepareWork).toHaveBeenCalledTimes(2);
  });
});

describe("再生サービス: 入口", () => {
  it("あとから押した作品の再生だけが鳴る", async () => {
    const playback = createTestPlaybackService();
    const first = deferred<Work>();
    playback.prepareWork
      .mockImplementationOnce(() => first.promise)
      .mockImplementationOnce(() => Promise.resolve(queueWork(2, 1)));

    const started1 = playback.service.playWork({ id: "work-1", status: "ok" }, { kind: "head" });
    await playback.service.playWork({ id: "work-2", status: "ok" }, { kind: "head" });
    first.resolve(queueWork(1, 1));
    await started1;

    const entry = currentEntry(playback.service.getState().queue);
    expect(entry?.kind === "track" && entry.workId).toBe("work-2");
  });

  it("Files の再生は選んだファイルから、フォルダーの音声をまとめてキューに入れる", () => {
    const playback = createTestPlaybackService();
    playback.service.playFiles(
      [
        { path: "dir/a.wav" as never, title: "a.wav" },
        { path: "dir/b.wav" as never, title: "b.wav" },
      ],
      1,
    );
    const { queue } = playback.service.getState();
    expect(queue.entries).toHaveLength(2);
    expect(currentEntry(queue)).toMatchObject({ kind: "file", path: "dir/b.wav" });
    expect(playback.engine().loads).toEqual([
      { url: "dir/b.wav", pendingSeekSec: undefined, autoplay: true },
    ]);
  });
});

describe("再生サービス: 入力の列", () => {
  it("聞き手の中で呼んだ操作は、今の入力を終えてから順に処理する", () => {
    const playback = createTestPlaybackService();
    const { service } = playback;
    const seen: [PlaybackState, PlaybackState][] = [];
    let adjusted = false;
    service.subscribe(() => {
      if (adjusted) return;
      adjusted = true;
      service.setVolume(10);
    });
    service.subscribe((state, previous) => seen.push([state, previous]));

    service.dispatch({
      type: "replace",
      entries: wholeEntries(1, 2),
      cursorId: "w1t0",
      works: [queueWork(1, 2)],
    });

    expect(seen.map(([state]) => state.settings.volume)).toEqual([75, 10]);
    expect(seen[1]![1]).toBe(seen[0]![0]);
  });
});

describe("再生サービス: 記録", () => {
  function recording() {
    const playback = createTestPlaybackService();
    const writes: RecordWrite[] = [];
    const recorder = createPlaybackRecorder({
      write: (write) => {
        writes.push(write);
        return Promise.resolve();
      },
      writeOnPageHide: vi.fn(),
    });
    playback.service.subscribeEvents((event) => recorder.record(event));
    playback.service.registerDrain(recorder.drain);
    return { ...playback, writes, recorder };
  }

  it("作品まるごとの最後のトラックを聴き終えると聴了を書く", async () => {
    const { service, engine, writes } = recording();
    service.dispatch({
      type: "replace",
      entries: wholeEntries(1, 1),
      cursorId: "w1t0",
      works: [queueWork(1, 1)],
    });
    engine().callbacks.onReady();
    engine().callbacks.onPlay();
    engine().callbacks.onEnded();
    await settle();

    expect(writes.map((write) => write.type)).toContain("completed");
  });

  it("単独のトラックの項目では、止めても続きからを書かない", async () => {
    const { service, engine, writes } = recording();
    service.dispatch({
      type: "replace",
      entries: [singleEntry(1, 0)],
      cursorId: "s1t0",
      works: [queueWork(1, 1)],
    });
    engine().callbacks.onReady();
    engine().callbacks.onPlay();
    engine().currentTime = 5;
    await service.flushRecords();
    service.stop();
    await settle();

    expect(writes.map((write) => write.type)).toEqual(["lastPlayed"]);
  });

  it("flushRecords は今の位置を続きからとして書き、書き終わるまで待つ", async () => {
    const { service, engine } = createTestPlaybackService();
    const written = deferred<void>();
    const writes: RecordWrite[] = [];
    const recorder = createPlaybackRecorder({
      write: (write) => {
        writes.push(write);
        return write.type === "resume" ? written.promise : Promise.resolve();
      },
      writeOnPageHide: vi.fn(),
    });
    service.subscribeEvents((event) => recorder.record(event));
    service.registerDrain(recorder.drain);
    service.dispatch({
      type: "replace",
      entries: wholeEntries(1, 1),
      cursorId: "w1t0",
      works: [queueWork(1, 1)],
    });
    engine().callbacks.onReady();
    engine().callbacks.onPlay();
    engine().currentTime = 7;

    let flushed = false;
    const flushing = service.flushRecords().then(() => {
      flushed = true;
    });
    await settle();
    expect(writes.at(-1)).toMatchObject({ type: "resume", resume: { offsetSec: 7 } });
    expect(flushed).toBe(false);

    written.resolve();
    await flushing;
    expect(flushed).toBe(true);
  });
});

describe("記録係", () => {
  it("書き込みを1本の列で順に送り、失敗しても後ろを止めない", async () => {
    const order: string[] = [];
    const first = deferred<void>();
    const recorder = createPlaybackRecorder({
      write: (write) => {
        order.push(`start:${write.type}`);
        if (write.type === "lastPlayed")
          return first.promise.then(() => Promise.reject(new Error("x")));
        return Promise.resolve();
      },
      writeOnPageHide: vi.fn(),
    });
    const entries = wholeEntries(1, 1);
    const track = {
      kind: "work" as const,
      entry: entries[0]!,
      variantId: "v",
    } as unknown as Extract<Parameters<typeof recorder.record>[0], { type: "entered" }>["track"];
    recorder.record({ type: "entered", track });
    recorder.record({ type: "finished", track });
    await settle();
    expect(order).toEqual(["start:lastPlayed"]);

    first.resolve();
    await recorder.drain();
    expect(order).toEqual(["start:lastPlayed", "start:completed"]);
  });

  it("pagehide の続きからは列に積まず、すぐ送る", () => {
    const writeOnPageHide = vi.fn();
    const write = vi.fn(() => Promise.resolve());
    const recorder = createPlaybackRecorder({ write, writeOnPageHide });
    const track = {
      kind: "work" as const,
      entry: wholeEntries(1, 1)[0]!,
      variantId: "v",
    } as unknown as Extract<Parameters<typeof recorder.record>[0], { type: "checkpoint" }>["track"];

    recorder.record({ type: "checkpoint", reason: "pagehide", track, positionSec: 3 });

    expect(writeOnPageHide).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ type: "resume", reason: "pagehide" }),
    );
    expect(write).not.toHaveBeenCalled();
  });
});
