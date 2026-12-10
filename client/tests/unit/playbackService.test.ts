import { afterEach, describe, expect, it, vi } from "vitest";
import type { Work } from "@mimimilli/shared";
import type { PlaybackEvent, PlaybackState } from "../../src/entities/player/model/playbackMachine";
import { createPlaybackRecorder } from "../../src/entities/player/model/playbackRecorder";
import { currentEntry } from "../../src/entities/player/model/queue";
import type { RecordWrite } from "../../src/entities/player/model/recordPolicy";
import {
  createTestPlaybackService,
  enqueueWork,
  startPlayback,
  type TestPlayback,
} from "../helpers/playbackService";
import { queueWork, trackId, wholeEntries } from "../helpers/playQueueFixtures";

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

const currentTrackId = (state: PlaybackState) => {
  const entry = currentEntry(state.queue);
  return entry?.kind === "track" ? entry.trackId : null;
};

const preparedIds = (playback: TestPlayback) =>
  playback.prepareWork.mock.calls.map(([workId]) => workId);

const files = [
  { path: "dir/a.wav" as never, title: "a.wav" },
  { path: "dir/b.wav" as never, title: "b.wav" },
];

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("再生サービス: 先回りの準備", () => {
  it("作品の境目より前に次の作品を準備し、境目では待たずに次を読み込む", async () => {
    const playback = createTestPlaybackService();
    const { service } = playback;
    await startPlayback(playback, [queueWork(1, 2), queueWork(2, 1)]);
    await enqueueWork(playback, queueWork(2, 1));
    const engine = playback.engine();
    expect(preparedIds(playback)).toEqual(["work-1"]);

    engine.callbacks.onEnded();
    expect(currentTrackId(service.getState())).toBe(trackId(1, 1));
    expect(preparedIds(playback)).toEqual(["work-1", "work-2"]);
    await settle();

    engine.callbacks.onReady();
    engine.callbacks.onPlay();
    const loadsBefore = engine.loads.length;
    engine.callbacks.onEnded();

    expect(currentTrackId(service.getState())).toBe(trackId(2, 0));
    expect(engine.loads).toHaveLength(loadsBefore + 1);
    expect(engine.loads.at(-1)?.autoplay).toBe(true);
    expect(preparedIds(playback)).toHaveLength(2);
  });

  it("準備した作品の詳細が変わったら準備を捨て、頼み直す", async () => {
    const playback = createTestPlaybackService();
    await startPlayback(playback, [queueWork(1, 1), queueWork(2, 1)]);
    await enqueueWork(playback, queueWork(2, 1));
    await settle();
    expect(playback.service.getState().preparations["work-2"]?.status).toBe("ready");

    playback.service.workChanged("work-2");

    expect(preparedIds(playback)).toEqual(["work-1", "work-2", "work-2"]);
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

    expect(currentTrackId(playback.service.getState())).toBe(trackId(2, 0));
  });

  it("準備を待つ間に止めたら、準備が届いても鳴らさない", async () => {
    const playback = createTestPlaybackService();
    const pending = deferred<Work>();
    playback.prepareWork.mockImplementationOnce(() => pending.promise);

    const started = playback.service.playWork({ id: "work-1", status: "ok" }, { kind: "head" });
    playback.service.stop();
    pending.resolve(queueWork(1, 1));
    await started;

    expect(playback.service.getState().queue.entries).toHaveLength(0);
    expect(() => playback.engine()).toThrow();
  });

  it("Files の再生は選んだファイルから、フォルダーの音声をまとめてキューに入れる", () => {
    const playback = createTestPlaybackService();
    playback.service.playFiles(files, 1);
    const { queue } = playback.service.getState();
    expect(queue.entries).toHaveLength(2);
    expect(currentEntry(queue)).toMatchObject({ kind: "file", path: "dir/b.wav" });
    expect(playback.engine().loads).toEqual([
      { url: "dir/b.wav", pendingSeekSec: undefined, autoplay: true },
    ]);
  });
});

describe("再生サービス: キューへ追加", () => {
  const ids = (playback: TestPlayback) =>
    playback.service
      .getState()
      .queue.entries.map((entry) => (entry.kind === "track" ? entry.trackId : ""));

  it("詳細を取ってから作品まるごとで展開し、複数は渡した順にまとめて入る", async () => {
    const playback = createTestPlaybackService();
    await startPlayback(playback, [queueWork(1, 1)]);
    const slow = deferred<Work>();
    playback.loadWorkDetail.mockImplementation((workId) =>
      workId === "work-2" ? slow.promise : Promise.resolve(queueWork(3, 1)),
    );

    const pending = playback.service.enqueueWorks(
      [
        { id: "work-2", status: "ok" },
        { id: "work-3", status: "ok" },
      ],
      "end",
    );
    await settle();
    expect(ids(playback)).toEqual([trackId(1, 0)]);

    slow.resolve(queueWork(2, 2));
    await pending;
    expect(ids(playback)).toEqual([trackId(1, 0), trackId(2, 0), trackId(2, 1), trackId(3, 0)]);
    const added = playback.service.getState().queue.entries[1];
    expect(added?.kind === "track" && added.whole?.via).toBe("enqueue");
  });

  it("reset は前のキューの控えと取得待ちの追加を捨てる", async () => {
    const playback = createTestPlaybackService();
    await startPlayback(playback, [queueWork(1, 1)]);
    const slow = deferred<Work>();
    playback.loadWorkDetail.mockImplementation(() => slow.promise);
    const pending = playback.service.enqueueWorks([{ id: "work-2", status: "ok" }], "end");

    playback.service.reset();
    slow.resolve(queueWork(2, 1));
    await pending;
    expect(playback.service.getState().queue.entries).toEqual([]);
    playback.service.restorePrevious();
    expect(playback.service.getState().queue.entries).toEqual([]);
  });

  it("取得の遅い作品を先に押しても、押した順に入る", async () => {
    const playback = createTestPlaybackService();
    await startPlayback(playback, [queueWork(1, 1)]);
    const slow = deferred<Work>();
    playback.loadWorkDetail.mockImplementation((workId) =>
      workId === "work-2" ? slow.promise : Promise.resolve(queueWork(3, 1)),
    );

    const first = playback.service.enqueueWorks([{ id: "work-2", status: "ok" }], "next");
    const second = playback.service.enqueueWorks([{ id: "work-3", status: "ok" }], "next");
    const third = playback.service.enqueueTrack(
      { workId: "work-4", trackId: trackId(4, 0), title: "t", workTitle: "w" },
      "next",
    );
    await settle();
    expect(ids(playback)).toEqual([trackId(1, 0)]);

    slow.resolve(queueWork(2, 1));
    await Promise.all([first, second, third]);
    expect(ids(playback)).toEqual([trackId(1, 0), trackId(2, 0), trackId(3, 0), trackId(4, 0)]);
  });

  it("取れなかった作品は飛ばして残りを入れ、失敗を返す", async () => {
    const playback = createTestPlaybackService();
    await startPlayback(playback, [queueWork(1, 1)]);
    playback.loadWorkDetail.mockImplementation((workId) =>
      workId === "work-2" ? Promise.reject(new Error("boom")) : Promise.resolve(queueWork(3, 1)),
    );

    await expect(
      playback.service.enqueueWorks(
        [
          { id: "work-2", status: "ok" },
          { id: "work-3", status: "ok" },
        ],
        "end",
      ),
    ).rejects.toThrow("boom");
    expect(ids(playback)).toEqual([trackId(1, 0), trackId(3, 0)]);
  });

  it("展開では準備（実ファイルの確認）を呼ばず、詳細の取得は同時に4件までにする", async () => {
    const playback = createTestPlaybackService();
    await startPlayback(playback, [queueWork(1, 1)]);
    const prepared = playback.prepareWork.mock.calls.length;
    const gates = new Map<string, ReturnType<typeof deferred<Work>>>();
    playback.loadWorkDetail.mockImplementation((workId) => {
      const gate = deferred<Work>();
      gates.set(workId, gate);
      return gate.promise;
    });

    const pending = playback.service.enqueueWorks(
      Array.from({ length: 6 }, (_, i) => ({ id: `work-${i + 2}`, status: "ok" as const })),
      "end",
    );
    await settle();
    expect(playback.loadWorkDetail).toHaveBeenCalledTimes(4);

    for (const [workId, gate] of gates) gate.resolve(queueWork(Number(workId.slice(5)), 1));
    await settle();
    expect(playback.loadWorkDetail).toHaveBeenCalledTimes(6);
    for (const [workId, gate] of gates) gate.resolve(queueWork(Number(workId.slice(5)), 1));
    await pending;

    // 準備は鳴らす側の先回り（次の作品1つ）だけで、展開のために全件へは投げない
    expect(playback.prepareWork.mock.calls.length - prepared).toBeLessThanOrEqual(1);
    expect(ids(playback)).toEqual([1, 2, 3, 4, 5, 6, 7].map((n) => trackId(n, 0)));
  });

  it("詳細が返らない作品は上限で失敗にし、後ろの追加を止めない", async () => {
    vi.useFakeTimers();
    const playback = createTestPlaybackService({ detailTimeoutMs: 1000 });
    playback.loadWorkDetail.mockImplementation((workId) =>
      workId === "work-2" ? new Promise<Work>(() => {}) : Promise.resolve(queueWork(3, 1)),
    );

    const hung = playback.service.enqueueWorks([{ id: "work-2", status: "ok" }], "end");
    const hungResult = expect(hung).rejects.toThrow("タイムアウト");
    const after = playback.service.enqueueTrack(
      { workId: "work-4", trackId: trackId(4, 0), title: "t", workTitle: "w" },
      "end",
    );
    await vi.advanceTimersByTimeAsync(1000);
    await hungResult;
    await after;

    expect(ids(playback)).toEqual([trackId(4, 0)]);
  });
});

describe("再生サービス: 入力の列", () => {
  it("聞き手の中で呼んだ操作は、今の入力を終えてから順に処理する", () => {
    const { service } = createTestPlaybackService();
    const seen: [PlaybackState, PlaybackState][] = [];
    let adjusted = false;
    service.subscribe(() => {
      if (adjusted) return;
      adjusted = true;
      service.setVolume(10);
    });
    service.subscribe((state, previous) => seen.push([state, previous]));

    service.playFiles(files, 0);

    expect(seen.map(([state]) => state.settings.volume)).toEqual([75, 10]);
    expect(seen[1]![1]).toBe(seen[0]![0]);
  });

  it("聞き手やコマンドが例外を出しても、ほかの聞き手と残りの入力は流れる", () => {
    const reportError = vi.fn();
    vi.stubGlobal("reportError", reportError);
    const playback = createTestPlaybackService();
    const { service } = playback;
    const events: PlaybackEvent["type"][] = [];
    let adjusted = false;
    service.subscribe(() => {
      if (adjusted) return;
      adjusted = true;
      service.setVolume(10);
      throw new Error("listener");
    });
    service.subscribeEvents((event) => events.push(event.type));

    service.playFiles(files, 0);
    vi.mocked(playback.engine().setVolume).mockImplementation(() => {
      throw new Error("engine");
    });
    service.setVolume(20);
    service.setVolume(30);

    expect(events).toContain("entered");
    expect(service.getState().settings.volume).toBe(30);
    expect(reportError).toHaveBeenCalledTimes(3);
  });

  it("鳴らしている間だけ、5秒ごとに続きからの出来事を出す", async () => {
    vi.useFakeTimers();
    const playback = createTestPlaybackService();
    await startPlayback(playback, [queueWork(1, 1)]);
    const reasons: string[] = [];
    playback.service.subscribeEvents((event) => {
      if (event.type === "checkpoint") reasons.push(event.reason);
    });

    vi.advanceTimersByTime(5000);
    expect(reasons).toEqual(["interval"]);

    playback.engine().callbacks.onPause();
    vi.advanceTimersByTime(15000);
    expect(reasons).toEqual(["interval", "pause"]);
  });

  it("破棄したあとに届いた準備の結果では、engine を作らない", async () => {
    const playback = createTestPlaybackService();
    const pending = deferred<Work>();
    playback.prepareWork.mockImplementationOnce(() => pending.promise);
    await enqueueWork(playback, queueWork(1, 1));
    playback.service.play();

    playback.service.destroy();
    pending.resolve(queueWork(1, 1));
    await settle();

    expect(() => playback.engine()).toThrow();
  });
});

describe("再生サービス: 記録", () => {
  function record(playback: TestPlayback, write: (write: RecordWrite) => Promise<void>) {
    const recorder = createPlaybackRecorder({ write, writeOnPageHide: vi.fn() });
    playback.service.subscribeEvents((event) => recorder.record(event));
    playback.service.registerDrain(recorder.drain);
  }

  function recording() {
    const playback = createTestPlaybackService();
    const writes: RecordWrite[] = [];
    record(playback, (write) => {
      writes.push(write);
      return Promise.resolve();
    });
    return { playback, writes };
  }

  it("作品まるごとの最後のトラックを聴き終えると聴了を書く", async () => {
    const { playback, writes } = recording();
    await startPlayback(playback, [queueWork(1, 1)]);
    playback.engine().callbacks.onEnded();
    await settle();

    expect(writes.map((write) => write.type)).toContain("completed");
  });

  it("単独のトラックの項目では、止めても続きからを書かない", async () => {
    const { playback, writes } = recording();
    const { service } = playback;
    playback.prepareWork.mockResolvedValue(queueWork(1, 1));
    await service.enqueueTrack(
      { workId: "work-1", trackId: trackId(1, 0), title: "t", workTitle: "w" },
      "end",
    );
    service.play();
    await settle();
    playback.engine().callbacks.onReady();
    playback.engine().callbacks.onPlay();
    playback.engine().currentTime = 5;
    await service.flushRecords();
    service.stop();
    await settle();

    expect(writes.map((write) => write.type)).toEqual(["lastPlayed"]);
  });

  it("flushRecords は今の位置を続きからとして書き、書き終わるまで待つ", async () => {
    const playback = createTestPlaybackService();
    const written = deferred<void>();
    const writes: RecordWrite[] = [];
    record(playback, (write) => {
      writes.push(write);
      return write.type === "resume" ? written.promise : Promise.resolve();
    });
    await startPlayback(playback, [queueWork(1, 1)]);
    playback.engine().currentTime = 7;

    let flushed = false;
    const flushing = playback.service.flushRecords().then(() => {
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
  const trackOf = <T extends PlaybackEvent["type"]>(_type: T) =>
    ({
      kind: "work",
      entry: wholeEntries(1, 1)[0]!,
      variantId: "v",
    }) as unknown as Extract<PlaybackEvent, { type: "entered" }>["track"];

  it("書き込みを1本の列で順に送り、失敗しても後ろを止めない", async () => {
    const order: string[] = [];
    const first = deferred<void>();
    const recorder = createPlaybackRecorder({
      write: (write) => {
        order.push(`start:${write.type}`);
        if (write.type === "lastPlayed") {
          return first.promise.then(() => Promise.reject(new Error("x")));
        }
        return Promise.resolve();
      },
      writeOnPageHide: vi.fn(),
    });
    const track = trackOf("entered");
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

    recorder.record({
      type: "checkpoint",
      reason: "pagehide",
      track: trackOf("checkpoint"),
      positionSec: 3,
    });

    expect(writeOnPageHide).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ type: "resume", reason: "pagehide" }),
    );
    expect(write).not.toHaveBeenCalled();
  });
});
