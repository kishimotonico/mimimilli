import { afterEach, describe, expect, it, vi } from "vitest";
import { WORK_EXPANSION_MAX_WORKS, type Work, type WorkExpansion } from "@mimimilli/shared";
import { ApiRequestError } from "../../src/shared/api/http";
import type { PlaybackEvent } from "../../src/entities/player/model/playbackIO";
import type { PlaybackState } from "../../src/entities/player/model/playbackState";
import { createPlaybackRecorder } from "../../src/entities/player/model/playbackRecorder";
import { currentEntry } from "../../src/entities/player/model/queue";
import {
  NothingEnqueuedError,
  playFilesRequest,
} from "../../src/entities/player/model/queueRequest";
import type { RecordWrite } from "../../src/entities/player/model/recordPolicy";
import {
  createTestPlaybackService,
  enqueueWork,
  expansionsFrom,
  insertRequest,
  replaceRequest,
  startPlayback,
  untilLoaded,
  type TestPlayback,
} from "../helpers/playbackService";
import {
  queueWork,
  trackId,
  trackLabelOf,
  variantId,
  wholeEntries,
} from "../helpers/playQueueFixtures";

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
    expect(playback.service.getState().preparations.works["work-2"]?.status).toBe("ready");

    playback.service.workChanged("work-2");

    expect(preparedIds(playback)).toEqual(["work-1", "work-2", "work-2"]);
  });
});

describe("再生サービス: 入口", () => {
  it("置き換えは展開を1回頼み、準備は状態機械が1回だけ頼む", async () => {
    const playback = createTestPlaybackService();
    playback.serve([queueWork(1, 2)]);

    await playback.service.enqueue(replaceRequest("work-1"));
    await untilLoaded(playback.service);

    expect(playback.expandWorks).toHaveBeenCalledExactlyOnceWith(
      [{ workId: "work-1", variant: { kind: "default" } }],
      expect.any(AbortSignal),
    );
    expect(preparedIds(playback)).toEqual(["work-1"]);
    expect(currentTrackId(playback.service.getState())).toBe(trackId(1, 0));
  });

  it("続きからは、続きからの構成を頼み、その行と秒から鳴らす", async () => {
    const playback = createTestPlaybackService();
    const resume = { variantId: variantId(1), trackId: trackId(1, 1), offsetSec: 30 };
    playback.serve([queueWork(1, 3, { resume })]);

    await playback.service.enqueue(replaceRequest("work-1", { kind: "resume" }));
    await untilLoaded(playback.service);

    expect(playback.expandWorks.mock.calls[0]![0]).toEqual([
      { workId: "work-1", variant: { kind: "resume" } },
    ]);
    const state = playback.service.getState();
    expect(currentTrackId(state)).toBe(trackId(1, 1));
    expect(state.positionSec).toBe(30);
    const entry = currentEntry(state.queue);
    expect(entry?.kind === "track" && entry.whole?.startedFrom).toBe("resume");
  });

  it("あとから押した作品の再生だけが鳴る", async () => {
    const playback = createTestPlaybackService();
    playback.serve([queueWork(1, 1), queueWork(2, 1)]);
    const first = deferred<WorkExpansion[]>();
    playback.expandWorks.mockImplementationOnce(() => first.promise);

    const started1 = playback.service.enqueue(replaceRequest("work-1"));
    await playback.service.enqueue(replaceRequest("work-2"));
    first.resolve(
      expansionsFrom(new Map([["work-1", queueWork(1, 1)]]), [
        { workId: "work-1", variant: { kind: "default" } },
      ]),
    );
    await started1;

    expect(currentTrackId(playback.service.getState())).toBe(trackId(2, 0));
  });

  it("展開を待つ間に止めたら、届いても鳴らさない", async () => {
    const playback = createTestPlaybackService();
    playback.serve([queueWork(1, 1)]);
    const pending = deferred<WorkExpansion[]>();
    playback.expandWorks.mockImplementationOnce(() => pending.promise);

    const started = playback.service.enqueue(replaceRequest("work-1"));
    playback.service.stop();
    pending.resolve([]);
    await started;

    expect(playback.service.getState().queue.entries).toHaveLength(0);
    expect(() => playback.engine()).toThrow();
  });

  it.each([
    ["登録されていない", () => [] as Work[]],
    ["鳴らせない", () => [{ ...queueWork(9, 1), status: "missing" as const }]],
  ])("%s作品の置き換えは、今のキューを保って失敗を返す", async (_label, served) => {
    const playback = createTestPlaybackService();
    await startPlayback(playback, [queueWork(1, 1)]);
    playback.serve(served());
    const before = playback.service.getState().queue;

    const result = playback.service.enqueue(replaceRequest("work-9"));

    await expect(result).rejects.toBeInstanceOf(NothingEnqueuedError);
    await expect(result).rejects.toMatchObject({ skipped: 1 });
    expect(playback.service.getState().queue).toBe(before);
  });

  it("作品ページが古く、押したトラックが作品に無い置き換えも失敗を返す", async () => {
    const playback = createTestPlaybackService();
    playback.serve([queueWork(1, 2)]);

    await expect(
      playback.service.enqueue(
        replaceRequest("work-1", {
          kind: "track",
          trackId: "00000000-0000-4000-8000-000000000000",
        }),
      ),
    ).rejects.toBeInstanceOf(NothingEnqueuedError);
    expect(playback.service.getState().queue.entries).toEqual([]);
  });

  it("同じまとまりを鳴らしている間のトラック行は、展開せずにそこへ移る", async () => {
    const playback = createTestPlaybackService();
    await startPlayback(playback, [queueWork(1, 3)]);
    const before = playback.service.getState().queue.entries;

    await playback.service.enqueue(
      replaceRequest("work-1", { kind: "track", trackId: trackId(1, 2) }),
    );

    expect(playback.expandWorks).toHaveBeenCalledTimes(1);
    expect(playback.service.getState().queue.entries).toBe(before);
    expect(currentTrackId(playback.service.getState())).toBe(trackId(1, 2));
  });

  it("Files の再生は選んだファイルから、フォルダーの音声をまとめてキューに入れる", async () => {
    const playback = createTestPlaybackService();
    await playback.service.enqueue(playFilesRequest(files, 1));
    const { queue } = playback.service.getState();
    expect(queue.entries).toHaveLength(2);
    expect(currentEntry(queue)).toMatchObject({ kind: "file", path: "dir/b.wav" });
    expect(playback.engine().loads).toEqual([
      { url: "dir/b.wav", pendingSeekSec: undefined, autoplay: true },
    ]);
    expect(playback.expandWorks).not.toHaveBeenCalled();
  });
});

describe("再生サービス: キューへ追加", () => {
  const ids = (playback: TestPlayback) =>
    playback.service
      .getState()
      .queue.entries.map((entry) => (entry.kind === "track" ? entry.trackId : ""));

  /** expandWorks を、workId ごとに渡した promise で答えるようにする */
  function gateExpansions(playback: TestPlayback, gates: Record<string, Promise<void>>) {
    const library = new Map([2, 3, 4].map((n) => [`work-${n}`, queueWork(n, 1)]));
    playback.expandWorks.mockImplementation(async (works) => {
      await Promise.all(works.map(({ workId }) => gates[workId]));
      return expansionsFrom(library, works);
    });
  }

  it("複数の作品は1回の展開で、渡した順にまとめて入る", async () => {
    const playback = createTestPlaybackService();
    await startPlayback(playback, [queueWork(1, 1)]);
    playback.serve([queueWork(2, 2), queueWork(3, 1)]);

    const result = await playback.service.enqueue(insertRequest(["work-2", "work-3"]));

    expect(result).toEqual({ skipped: 0 });
    expect(playback.expandWorks).toHaveBeenCalledTimes(2);
    expect(ids(playback)).toEqual([trackId(1, 0), trackId(2, 0), trackId(2, 1), trackId(3, 0)]);
    const added = playback.service.getState().queue.entries[1];
    expect(added?.kind === "track" && added.whole?.startedFrom).toBe("head");
    expect(added?.kind === "track" && added.label).toEqual(trackLabelOf(2, 0));
  });

  it("100作品を足しても展開は1回で、準備は先回りの1作品までにとどまる", async () => {
    const playback = createTestPlaybackService();
    await startPlayback(playback, [queueWork(1, 1)]);
    const works = Array.from({ length: 100 }, (_, i) => queueWork(i + 2, 1));
    playback.serve(works);
    const prepared = playback.prepareWork.mock.calls.length;
    const expanded = playback.expandWorks.mock.calls.length;

    await playback.service.enqueue(insertRequest(works.map((work) => work.id)));

    expect(playback.expandWorks.mock.calls.length - expanded).toBe(1);
    expect(playback.prepareWork.mock.calls.length - prepared).toBeLessThanOrEqual(1);
    expect(playback.service.getState().queue.entries).toHaveLength(101);
  });

  it("上限を超える数は上限ごとに分けて頼む", async () => {
    const playback = createTestPlaybackService();
    const works = Array.from({ length: WORK_EXPANSION_MAX_WORKS * 2 + 1 }, (_, i) =>
      queueWork(i + 1, 1),
    );
    playback.serve(works);

    await playback.service.enqueue(insertRequest(works.map((work) => work.id)));

    expect(playback.expandWorks.mock.calls.map(([chunk]) => chunk.length)).toEqual([
      WORK_EXPANSION_MAX_WORKS,
      WORK_EXPANSION_MAX_WORKS,
      1,
    ]);
    expect(playback.service.getState().queue.entries).toHaveLength(works.length);
  });

  it.each([
    ["reset", (playback: TestPlayback) => playback.service.reset()],
    ["stop", (playback: TestPlayback) => playback.service.stop()],
    [
      "置き換え",
      (playback: TestPlayback) => void playback.service.enqueue(playFilesRequest(files, 0)),
    ],
  ])("%s は取得待ちの追加を捨て、裏の取得も止める", async (_label, discard) => {
    const playback = createTestPlaybackService();
    await startPlayback(playback, [queueWork(1, 1)]);
    const slow = deferred<void>();
    gateExpansions(playback, { "work-2": slow.promise });
    const pending = playback.service.enqueue(insertRequest(["work-2"]));
    await settle();
    const signal = playback.expandWorks.mock.calls.at(-1)![1];

    discard(playback);
    slow.resolve();
    await pending;
    await settle();

    expect(signal.aborted).toBe(true);
    expect(ids(playback)).not.toContain(trackId(2, 0));
  });

  it("reset は前のキューの控えも捨てる", async () => {
    const playback = createTestPlaybackService();
    await startPlayback(playback, [queueWork(1, 1)]);
    playback.service.reset();
    playback.service.restorePrevious();
    expect(playback.service.getState().queue.entries).toEqual([]);
  });

  it("取得の遅い作品を先に押しても、押した順に入る", async () => {
    const playback = createTestPlaybackService();
    await startPlayback(playback, [queueWork(1, 1)]);
    const slow = deferred<void>();
    gateExpansions(playback, { "work-2": slow.promise });

    const first = playback.service.enqueue(insertRequest(["work-2"], "next"));
    const second = playback.service.enqueue(insertRequest(["work-3"], "next"));
    const third = playback.service.enqueue({
      items: [{ kind: "track", workId: "work-4", trackId: trackId(4, 0) }],
      place: { kind: "insert", at: "next" },
    });
    await settle();
    expect(ids(playback)).toEqual([trackId(1, 0)]);

    slow.resolve();
    await Promise.all([first, second, third]);
    expect(ids(playback)).toEqual([trackId(1, 0), trackId(2, 0), trackId(3, 0), trackId(4, 0)]);
  });

  it("取れなかった作品は飛ばして残りを入れ、飛ばした数を返す。1つも入らなければ失敗を返す", async () => {
    const playback = createTestPlaybackService();
    await startPlayback(playback, [queueWork(1, 1)]);
    playback.serve([queueWork(2, 1), { ...queueWork(3, 1), status: "error" }]);

    const result = await playback.service.enqueue(insertRequest(["work-9", "work-2", "work-3"]));

    expect(result).toEqual({ skipped: 2 });
    expect(ids(playback)).toEqual([trackId(1, 0), trackId(2, 0)]);
    await expect(
      playback.service.enqueue(insertRequest(["work-9", "work-3"])),
    ).rejects.toMatchObject({ skipped: 2 });
    await expect(
      playback.service.enqueue({
        items: [{ kind: "track", workId: "work-2", trackId: trackId(9, 0) }],
        place: { kind: "insert", at: "end" },
      }),
    ).rejects.toMatchObject({ skipped: 1 });
    expect(ids(playback)).toEqual([trackId(1, 0), trackId(2, 0)]);
  });

  it("分けて頼んだうち1つが失敗しても、届いた分を入れ、失敗した分を飛ばした数に入れる", async () => {
    const playback = createTestPlaybackService();
    const works = Array.from({ length: WORK_EXPANSION_MAX_WORKS + 1 }, (_, i) =>
      queueWork(i + 1, 1),
    );
    playback.serve(works);
    const library = new Map(works.map((work) => [work.id, work]));
    playback.expandWorks.mockImplementation(async (chunk) => {
      if (chunk.length === 1) throw new Error("boom");
      return expansionsFrom(library, chunk);
    });

    const result = await playback.service.enqueue(insertRequest(works.map((work) => work.id)));

    expect(result).toEqual({ skipped: 1 });
    expect(playback.service.getState().queue.entries).toHaveLength(WORK_EXPANSION_MAX_WORKS);
  });

  it("移動すると、取得待ちの置き換えを捨てて取得も止める", async () => {
    const playback = createTestPlaybackService();
    await startPlayback(playback, [queueWork(1, 2)]);
    const slow = deferred<void>();
    gateExpansions(playback, { "work-2": slow.promise });
    const pending = playback.service.enqueue(replaceRequest("work-2"));
    await settle();
    const signal = playback.expandWorks.mock.calls.at(-1)![1];

    playback.service.jumpTo(playback.service.getState().queue.entries[1]!.id);
    slow.resolve();
    await pending;

    expect(signal.aborted).toBe(true);
    expect(ids(playback)).toEqual([trackId(1, 0), trackId(1, 1)]);
  });

  it("展開に失敗したら何も入れずに失敗を返す", async () => {
    const playback = createTestPlaybackService();
    await startPlayback(playback, [queueWork(1, 1)]);
    playback.expandWorks.mockRejectedValueOnce(new Error("boom"));

    await expect(playback.service.enqueue(insertRequest(["work-1"]))).rejects.toThrow("boom");
    expect(ids(playback)).toEqual([trackId(1, 0)]);
  });

  it("指定の項目の前へ入れる", async () => {
    const playback = createTestPlaybackService();
    await startPlayback(playback, [queueWork(1, 2)]);
    playback.serve([queueWork(2, 1)]);
    const [, second] = playback.service.getState().queue.entries;

    await playback.service.enqueue(insertRequest(["work-2"], { before: second!.id }));

    expect(ids(playback)).toEqual([trackId(1, 0), trackId(2, 0), trackId(1, 1)]);
  });

  it("展開が返らない作品は上限で失敗にし、後ろの追加を止めない", async () => {
    vi.useFakeTimers();
    const playback = createTestPlaybackService({ expansionTimeoutMs: 1000 });
    gateExpansions(playback, { "work-2": new Promise<void>(() => {}) });

    const hung = playback.service.enqueue(insertRequest(["work-2"]));
    const hungResult = expect(hung).rejects.toThrow("タイムアウト");
    const after = playback.service.enqueue(insertRequest(["work-4"]));
    await vi.advanceTimersByTimeAsync(1000);
    await hungResult;
    await after;

    expect(ids(playback)).toEqual([trackId(4, 0)]);
  });
});

describe("再生サービス: 入力の列", () => {
  it("聞き手の中で呼んだ操作は、今の入力を終えてから順に処理する", async () => {
    const { service } = createTestPlaybackService();
    const seen: [PlaybackState, PlaybackState][] = [];
    let adjusted = false;
    service.subscribe(() => {
      if (adjusted) return;
      adjusted = true;
      service.setRepeat("queue");
    });
    service.subscribe((state, previous) => seen.push([state, previous]));

    await service.enqueue(playFilesRequest(files, 0));

    expect(seen.map(([state]) => state.queue.repeat)).toEqual(["off", "queue"]);
    expect(seen[1]![1]).toBe(seen[0]![0]);
  });

  it("聞き手やコマンドが例外を出しても、ほかの聞き手と残りの入力は流れる", async () => {
    const reportError = vi.fn();
    vi.stubGlobal("reportError", reportError);
    const playback = createTestPlaybackService();
    const { service } = playback;
    const events: PlaybackEvent["type"][] = [];
    let adjusted = false;
    service.subscribe(() => {
      if (adjusted) return;
      adjusted = true;
      service.setRepeat("queue");
      throw new Error("listener");
    });
    service.subscribeEvents((event) => events.push(event.type));

    await service.enqueue(playFilesRequest(files, 0));
    vi.mocked(playback.engine().seek).mockImplementation(() => {
      throw new Error("engine");
    });
    service.seek(20);
    service.seek(30);

    expect(events).toContain("entered");
    expect(service.getState().queue.repeat).toBe("queue");
    expect(service.getState().positionSec).toBe(30);
    expect(reportError).toHaveBeenCalledTimes(3);
  });

  it("音量・速度・左右の入れ替えは engine と設定の聞き手へ届き、再生の状態は変えない", async () => {
    const playback = createTestPlaybackService();
    const { service } = playback;
    await service.enqueue(playFilesRequest(files, 0));
    const state = service.getState();
    const seen: number[] = [];
    service.subscribeSettings((settings) => seen.push(settings.volume));

    service.setVolume(150);
    service.setVolume(100);
    service.setPlaybackRate(1.5);
    service.setChannelSwap(true);

    expect(seen).toEqual([100, 100, 100]);
    expect(playback.engine().setVolume).toHaveBeenCalledExactlyOnceWith(100);
    expect(playback.engine().setPlaybackRate).toHaveBeenCalledWith(1.5);
    expect(playback.engine().setChannelSwap).toHaveBeenCalledWith(true);
    expect(service.getState()).toBe(state);
  });

  it("速度を変えたあとに読み込むトラックは、新しい速度で読み込む", async () => {
    const playback = createTestPlaybackService();
    const { service } = playback;
    await service.enqueue(playFilesRequest(files, 0));
    service.setPlaybackRate(1.5);

    service.next();

    const load = vi.mocked(playback.engine().load);
    expect(load).toHaveBeenCalledTimes(2);
    expect(load.mock.calls[1]).toEqual([
      "dir/b.wav",
      expect.objectContaining({ playbackRate: 1.5 }),
    ]);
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
    const pending = deferred<ReturnType<typeof queueWork>>();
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
    playback.serve([queueWork(1, 1)]);
    await service.enqueue({
      items: [{ kind: "track", workId: "work-1", trackId: trackId(1, 0) }],
      place: { kind: "insert", at: "end" },
    });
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
  const trackOf = (n = 1) =>
    ({
      kind: "work",
      entry: wholeEntries(n, 1)[0]!,
      variantId: "v",
    }) as unknown as Extract<PlaybackEvent, { type: "entered" }>["track"];

  const checkpoint = (positionSec: number, n = 1, reason: "interval" | "pagehide" = "interval") =>
    ({ type: "checkpoint", reason, track: trackOf(n), positionSec }) as PlaybackEvent;

  const options = {
    sendTimeoutMs: 100,
    retryDelayMs: 10,
    maxAttempts: 3,
    drainTimeoutMs: 50,
  };

  const offsets = (writes: RecordWrite[]) =>
    writes.map((write) => (write.type === "resume" ? write.resume.offsetSec : write.type));

  it("続きからは作品ごとに最新の1件だけを送り、古い未送信は捨てる", async () => {
    const sent: RecordWrite[] = [];
    const first = deferred<void>();
    const recorder = createPlaybackRecorder({
      ...options,
      write: (write) => {
        sent.push(write);
        return sent.length === 1 ? first.promise : Promise.resolve();
      },
      writeOnPageHide: vi.fn(),
    });
    recorder.record(checkpoint(1));
    recorder.record(checkpoint(2));
    recorder.record(checkpoint(3));
    recorder.record(checkpoint(4));
    first.resolve();
    await recorder.drain();

    expect(offsets(sent)).toEqual([1, 4]);
  });

  it("聴了と最後に再生は、失敗しても残って再試行で届き、上限で報告して捨てる", async () => {
    vi.useFakeTimers();
    const sent: string[] = [];
    let failures = 1;
    const reportError = vi.fn();
    const recorder = createPlaybackRecorder({
      ...options,
      reportError,
      write: (write) => {
        sent.push(write.type);
        if (write.type === "completed" && failures-- > 0) return Promise.reject(new Error("x"));
        if (write.type === "lastPlayed") return Promise.reject(new Error("y"));
        return Promise.resolve();
      },
      writeOnPageHide: vi.fn(),
    });
    recorder.record({ type: "finished", track: trackOf() });
    await vi.advanceTimersByTimeAsync(options.retryDelayMs);
    expect(sent).toEqual(["completed", "completed"]);
    expect(reportError).not.toHaveBeenCalled();

    recorder.record({ type: "entered", track: trackOf(2) });
    await vi.advanceTimersByTimeAsync(options.retryDelayMs * 3);
    expect(sent.filter((type) => type === "lastPlayed")).toHaveLength(options.maxAttempts);
    expect(reportError).toHaveBeenCalledTimes(1);
  });

  it("同じ作品では聴了のあとに古い続きからを送らず、返らない1件で他の作品や後続が止まらない", async () => {
    vi.useFakeTimers();
    const sent: string[] = [];
    const reportError = vi.fn();
    const recorder = createPlaybackRecorder({
      ...options,
      reportError,
      write: (write, signal) => {
        sent.push(`${write.workId}:${write.type}`);
        if (write.workId !== "work-1" || write.type !== "lastPlayed") return Promise.resolve();
        return new Promise<void>((_, reject) => signal.addEventListener("abort", () => reject(1)));
      },
      writeOnPageHide: vi.fn(),
    });
    recorder.record({ type: "entered", track: trackOf(1) });
    recorder.record(checkpoint(5, 1));
    recorder.record({ type: "finished", track: trackOf(1) });
    recorder.record(checkpoint(5, 2));
    await vi.advanceTimersByTimeAsync(0);
    expect(sent).toEqual(["work-1:lastPlayed", "work-2:resume"]);

    await vi.advanceTimersByTimeAsync(
      (options.sendTimeoutMs + options.retryDelayMs) * options.maxAttempts,
    );
    expect(reportError).toHaveBeenCalledTimes(1);
    expect(sent.filter((entry) => entry.startsWith("work-1:")).at(-1)).toBe("work-1:completed");
    expect(sent).not.toContain("work-1:resume");
  });

  it("4xx は再試行せず捨てる。404 は報告しない", async () => {
    vi.useFakeTimers();
    const reportError = vi.fn();
    const sent: number[] = [];
    const statuses = [404, 400];
    const recorder = createPlaybackRecorder({
      ...options,
      reportError,
      write: () => {
        const status = statuses[sent.length]!;
        sent.push(status);
        return Promise.reject(new ApiRequestError(status, "x", "x"));
      },
      writeOnPageHide: vi.fn(),
    });
    recorder.record({ type: "finished", track: trackOf(1) });
    recorder.record({ type: "finished", track: trackOf(2) });
    await vi.advanceTimersByTimeAsync(options.retryDelayMs * 5);

    expect(sent).toEqual([404, 400]);
    expect(reportError).toHaveBeenCalledTimes(1);
  });

  it("drain は上限時間で、残りを持ったまま解決する", async () => {
    vi.useFakeTimers();
    const recorder = createPlaybackRecorder({
      ...options,
      write: () => new Promise<void>(() => {}),
      writeOnPageHide: vi.fn(),
    });
    recorder.record({ type: "finished", track: trackOf() });
    let drained = false;
    void recorder.drain().then(() => {
      drained = true;
    });
    await vi.advanceTimersByTimeAsync(options.drainTimeoutMs);
    expect(drained).toBe(true);
  });

  it("pagehide では、閉じる間際の続きからを送り始めずに積み、送信中を止めて、全部を keepalive で送る", async () => {
    const writeOnPageHide = vi.fn();
    const signals: AbortSignal[] = [];
    const write = vi.fn((_write: RecordWrite, signal: AbortSignal) => {
      signals.push(signal);
      return new Promise<void>(() => {});
    });
    const recorder = createPlaybackRecorder({ ...options, write, writeOnPageHide });
    recorder.record({ type: "entered", track: trackOf(1) });
    recorder.record({ type: "finished", track: trackOf(2) });
    recorder.flushOnPageHide(() => recorder.record(checkpoint(3, 1, "pagehide")));

    expect(writeOnPageHide.mock.calls.map(([write]) => `${write.workId}:${write.type}`)).toEqual([
      "work-1:lastPlayed",
      "work-1:resume",
      "work-2:completed",
    ]);
    expect(write.mock.calls.map(([write]) => write.type)).toEqual(["lastPlayed", "completed"]);
    expect(signals.every((signal) => signal.aborted)).toBe(true);
  });

  it("pagehide で閉じる間際の続きからを出す関数が投げても、報告して持っている書き込みを送る", () => {
    const writeOnPageHide = vi.fn();
    const reportError = vi.fn();
    const recorder = createPlaybackRecorder({
      ...options,
      reportError,
      write: () => new Promise<void>(() => {}),
      writeOnPageHide,
    });
    recorder.record({ type: "finished", track: trackOf(1) });
    recorder.flushOnPageHide(() => {
      throw new Error("x");
    });

    expect(reportError).toHaveBeenCalledTimes(1);
    expect(writeOnPageHide).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ type: "completed" }),
    );
  });

  it("pagehide で1件の送信が投げても、残りの書き込みを送り、投げた分を報告する", () => {
    const reportError = vi.fn();
    const writeOnPageHide = vi.fn((write: RecordWrite) => {
      if (write.workId === "work-1") throw new Error("x");
    });
    const recorder = createPlaybackRecorder({
      ...options,
      reportError,
      write: () => new Promise<void>(() => {}),
      writeOnPageHide,
    });
    recorder.record({ type: "finished", track: trackOf(1) });
    recorder.record({ type: "finished", track: trackOf(2) });
    recorder.flushOnPageHide(() => {});

    expect(writeOnPageHide).toHaveBeenCalledTimes(2);
    expect(reportError).toHaveBeenCalledTimes(1);
  });

  it("送信が時間内に終わらなければ、時間切れとして報告する", async () => {
    vi.useFakeTimers();
    const reportError = vi.fn();
    const recorder = createPlaybackRecorder({
      ...options,
      maxAttempts: 1,
      reportError,
      write: () => new Promise<void>(() => {}),
      writeOnPageHide: vi.fn(),
    });
    recorder.record({ type: "finished", track: trackOf(1) });
    await vi.advanceTimersByTimeAsync(options.sendTimeoutMs);

    expect(reportError).toHaveBeenCalledTimes(1);
    expect(reportError.mock.calls[0]![0]).toMatchObject({
      message: expect.stringContaining("時間内"),
    });
  });

  it("キャッシュへの反映は待ち、失敗したら報告して次の書き込みへ進む", async () => {
    const reportError = vi.fn();
    const order: string[] = [];
    const recorder = createPlaybackRecorder({
      ...options,
      reportError,
      write: (write) => {
        order.push(`write:${write.workId}`);
        return Promise.resolve(async () => {
          await Promise.resolve();
          order.push(`apply:${write.workId}`);
          if (write.workId === "work-1") throw new Error("apply");
        });
      },
      writeOnPageHide: vi.fn(),
    });
    recorder.record({ type: "finished", track: trackOf(1) });
    recorder.record({ type: "finished", track: trackOf(2) });
    await recorder.drain();

    expect(order).toEqual(["write:work-1", "write:work-2", "apply:work-1", "apply:work-2"]);
    expect(reportError).toHaveBeenCalledTimes(1);
  });

  it("reset は送信中の書き込みを止め、そのあとに届いた成功をキャッシュへ書かない", async () => {
    const responses = new Map<string, ReturnType<typeof deferred<() => void>>>();
    const signals = new Map<string, AbortSignal>();
    const recorder = createPlaybackRecorder({
      ...options,
      write: (write, signal) => {
        const response = deferred<() => void>();
        responses.set(write.workId, response);
        signals.set(write.workId, signal);
        return response.promise;
      },
      writeOnPageHide: vi.fn(),
    });
    const before = vi.fn();
    const after = vi.fn();
    recorder.record({ type: "finished", track: trackOf(1) });
    recorder.reset();
    expect(signals.get("work-1")?.aborted).toBe(true);
    recorder.record({ type: "finished", track: trackOf(2) });

    responses.get("work-1")!.resolve(before);
    responses.get("work-2")!.resolve(after);
    await recorder.drain();

    expect(before).not.toHaveBeenCalled();
    expect(after).toHaveBeenCalledTimes(1);
  });

  it("続きからの出来事が出ない pagehide でも、再試行待ちの聴了を keepalive で送る", async () => {
    vi.useFakeTimers();
    const writeOnPageHide = vi.fn();
    const write = vi.fn(() => Promise.reject(new Error("x")));
    const recorder = createPlaybackRecorder({ ...options, write, writeOnPageHide });
    recorder.record({ type: "finished", track: trackOf(1) });
    await vi.advanceTimersByTimeAsync(0);
    expect(write).toHaveBeenCalledTimes(1);

    recorder.flushOnPageHide(() => {});
    expect(writeOnPageHide).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ type: "completed" }),
    );
    await vi.advanceTimersByTimeAsync(options.retryDelayMs * 5);
    expect(write).toHaveBeenCalledTimes(1);
  });

  it("送信中の続きからの後ろに聴了があると、失敗しても送り直さず、pagehide でも聴了の前の続きからは送らない", async () => {
    vi.useFakeTimers();
    const first = deferred<void>();
    const sent: string[] = [];
    const writeOnPageHide = vi.fn();
    const recorder = createPlaybackRecorder({
      ...options,
      write: (write) => {
        sent.push(write.type);
        return sent.length === 1 ? first.promise : Promise.resolve();
      },
      writeOnPageHide,
    });
    recorder.record(checkpoint(1));
    recorder.record({ type: "finished", track: trackOf(1) });
    recorder.record({ type: "entered", track: trackOf(1) });
    recorder.record({ type: "entered", track: trackOf(1) });
    recorder.flushOnPageHide(() => recorder.record(checkpoint(2, 1, "pagehide")));
    expect(writeOnPageHide.mock.calls.map(([write]) => write.type)).toEqual([
      "completed",
      "lastPlayed",
      "resume",
    ]);
  });

  it("送信中の続きからが失敗したとき、後ろに聴了があれば送り直さない", async () => {
    vi.useFakeTimers();
    const first = deferred<void>();
    const sent: string[] = [];
    const reportError = vi.fn();
    const recorder = createPlaybackRecorder({
      ...options,
      reportError,
      write: (write) => {
        sent.push(write.type);
        return sent.length === 1 ? first.promise : Promise.resolve();
      },
      writeOnPageHide: vi.fn(),
    });
    recorder.record(checkpoint(1));
    recorder.record({ type: "finished", track: trackOf(1) });
    await vi.advanceTimersByTimeAsync(options.sendTimeoutMs);
    await vi.advanceTimersByTimeAsync(options.retryDelayMs * 5);

    expect(sent).toEqual(["resume", "completed"]);
    expect(reportError).not.toHaveBeenCalled();
  });

  it("drain は空になったら上限より前に解決する", async () => {
    vi.useFakeTimers();
    const recorder = createPlaybackRecorder({
      ...options,
      write: () => Promise.resolve(),
      writeOnPageHide: vi.fn(),
    });
    recorder.record({ type: "finished", track: trackOf(1) });
    let drained = false;
    void recorder.drain().then(() => {
      drained = true;
    });
    await vi.advanceTimersByTimeAsync(options.drainTimeoutMs - 1);
    expect(drained).toBe(true);
  });
});
