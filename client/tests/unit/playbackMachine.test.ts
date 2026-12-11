import { describe, expect, it } from "vitest";
import type { Work } from "@mimimilli/shared";
import type {
  PlaybackCommand,
  PlaybackEvent,
  PlaybackInput,
} from "../../src/entities/player/model/playbackIO";
import { transition } from "../../src/entities/player/model/playbackMachine";
import {
  durationOf,
  errorOf,
  initialPlaybackState,
  statusOf,
  type PlaybackState,
} from "../../src/entities/player/model/playbackState";
import { resolveEntry } from "../../src/entities/player/model/entryResolution";
import type { QueueEntry, RepeatMode } from "../../src/entities/player/model/queue";
import { fileEntry, queueWork, singleEntry, wholeEntries } from "../helpers/playQueueFixtures";

const decodeError = { source: "media" as const, message: "decode" };

interface Run {
  state: PlaybackState;
  commands: PlaybackCommand[];
  events: PlaybackEvent[];
}

/** 直前の入力で頼まれた準備に、works の作品で答える。答えた先でまた頼まれれば続けて答える */
type Step = PlaybackInput | { answer: readonly Work[] };

function answer(result: Run, works: readonly Work[]): Run {
  let current = result;
  for (;;) {
    const work = current.commands.flatMap((command) =>
      command.type === "prepareWork"
        ? works
            .filter((candidate) => candidate.id === command.workId)
            .map((w) => [command, w] as const)
        : [],
    )[0];
    if (!work) return current;
    const [command, prepared] = work;
    current = transition(current.state, {
      type: "workPrepared",
      requestId: command.requestId,
      work: prepared,
    });
  }
}

/** 入力を順に流す。commands・events は最後の入力の分 */
function run(state: PlaybackState, ...steps: Step[]): Run {
  let result: Run = { state, commands: [], events: [] };
  for (const step of steps) {
    result = "answer" in step ? answer(result, step.answer) : transition(result.state, step);
  }
  return result;
}

function replace(entries: readonly QueueEntry[], cursorId: string, positionSec = 0): PlaybackInput {
  return { type: "replace", entries, cursorId, positionSec };
}

const READY: PlaybackInput[] = [{ type: "audioReady" }, { type: "audioPlaying" }];

/** 作品1（3トラック）をまるごとで入れ、準備済みで鳴らしている状態 */
function playing(
  entries: QueueEntry[] = wholeEntries(1, 3),
  cursorId = entries[0]!.id,
  repeat: RepeatMode = "off",
) {
  return run(
    initialPlaybackState(),
    { type: "setRepeat", repeat },
    replace(entries, cursorId),
    { answer: [queueWork(1, 3)] },
    ...READY,
  ).state;
}

const types = (items: { type: string }[]) => items.map((item) => item.type);
const statusIn = (state: PlaybackState) => statusOf(state.phase);
const errorIn = (state: PlaybackState) => errorOf(state.phase);
const loads = (commands: PlaybackCommand[]) =>
  commands.flatMap((command) => (command.type === "load" ? [command] : []));
const loadedEntryId = (commands: PlaybackCommand[]) => loads(commands)[0]?.track.entry.id;

describe("鳴らし始める", () => {
  it("置き換えて準備が届くと、始める秒で読み込み「項目に入った」を出す", () => {
    const result = run(initialPlaybackState(), replace(wholeEntries(1, 3), "w1t1", 4), {
      answer: [queueWork(1, 3)],
    });
    expect(statusIn(result.state)).toBe("loading");
    expect(result.commands).toEqual([
      expect.objectContaining({ type: "load", audioSec: 4, autoplay: true, reusesAsset: false }),
    ]);
    expect(types(result.events)).toEqual(["entered"]);
    expect(statusIn(run(result.state, ...READY).state)).toBe("playing");
  });

  it("準備していない作品は準備を頼んで待ち、届いたら読み込む", () => {
    const waiting = run(initialPlaybackState(), replace(wholeEntries(1, 3), "w1t0"));
    expect(statusIn(waiting.state)).toBe("loading");
    expect(waiting.commands).toEqual([{ type: "prepareWork", workId: "work-1", requestId: 1 }]);
    const loaded = run(waiting.state, {
      type: "workPrepared",
      requestId: 1,
      work: queueWork(1, 3),
    });
    expect(loadedEntryId(loaded.commands)).toBe("w1t0");
  });

  it("空のキューへ足したときは鳴らさず一時停止で待ち、再生で読み込む", () => {
    for (const at of ["next", "end"] as const) {
      const added = run(initialPlaybackState(), {
        type: "insert",
        entries: wholeEntries(1, 2),
        at,
      });
      expect(statusIn(added.state)).toBe("paused");
      expect(added.state.queue.cursorId).toBe("w1t0");
      expect(added.commands).toEqual([{ type: "prepareWork", workId: "work-1", requestId: 1 }]);
      const prepared = run(added.state, {
        type: "workPrepared",
        requestId: 1,
        work: queueWork(1, 2),
      });
      expect(statusIn(prepared.state)).toBe("paused");
      expect(durationOf(prepared.state)).toBe(10);
      const started = run(prepared.state, { type: "play" });
      expect(loads(started.commands)).toHaveLength(1);
      expect(statusIn(started.state)).toBe("loading");
    }
  });
});

describe("送り", () => {
  it("自然な終わりは「聴き終えた」を出して次へ移り、続きからは書かない", () => {
    const result = run(playing(), { type: "audioEnded" });
    expect(types(result.events)).toEqual(["finished", "entered", "queueChanged"]);
    expect(loadedEntryId(result.commands)).toBe("w1t1");
  });

  it("次へは離れる直前の位置を出してから移り、「聴き終えた」は出さない", () => {
    const result = run(playing(), { type: "audioTimeChanged", audioSec: 7 }, { type: "next" });
    expect(result.events[0]).toEqual(
      expect.objectContaining({ type: "checkpoint", reason: "leave", positionSec: 7 }),
    );
    expect(types(result.events)).not.toContain("finished");
    expect(loadedEntryId(result.commands)).toBe("w1t1");
  });

  it("最後の項目で次へは何もしない", () => {
    const last = playing(wholeEntries(1, 3), "w1t2");
    expect(run(last, { type: "next" }).state).toBe(last);
  });

  it("一時停止中の次へは一時停止のまま読み込む", () => {
    const paused = run(playing(), { type: "audioPaused" }).state;
    const result = run(paused, { type: "next" });
    expect(loads(result.commands)[0]?.autoplay).toBe(false);
    expect(statusIn(result.state)).toBe("paused");
  });

  it.each([
    ["off", "ended", undefined, ["finished"]],
    ["track", "playing", undefined, []],
    ["queue", "loading", "w1t0", ["finished", "entered", "queueChanged"]],
  ] as const)("リピート %s で最後の項目を聴き終えると %s", (repeat, status, loadedId, events) => {
    const result = run(playing(wholeEntries(1, 3), "w1t2", repeat), { type: "audioEnded" });
    expect(statusIn(result.state)).toBe(status);
    expect(loadedEntryId(result.commands)).toBe(loadedId);
    expect(types(result.events)).toEqual(events);
    if (repeat === "track") {
      expect(result.commands).toEqual([{ type: "seek", audioSec: 0 }, { type: "play" }]);
    }
  });

  describe("終端で止まったあと", () => {
    const ended = () => run(playing(wholeEntries(1, 3), "w1t2"), { type: "audioEnded" }).state;

    it("シークで戻すと一時停止になり、再生は戻した位置から同じトラックを鳴らす", () => {
      const seeked = run(ended(), { type: "seek", positionSec: 4 });
      expect(statusIn(seeked.state)).toBe("paused");
      const added = run(seeked.state, {
        type: "insert",
        entries: [fileEntry("extra")],
        at: "end",
      });
      const played = run(added.state, { type: "play" });
      expect(played.commands).toEqual([{ type: "play" }]);
      expect(played.state.queue.cursorId).toBe("w1t2");
      expect(played.state.positionSec).toBe(4);
      expect(run(played.state, { type: "audioPlaying" }).commands).toEqual([]);
    });

    it("時間の知らせ・flush・pagehide では ended のままで、続きからを出さない", () => {
      const result = run(
        ended(),
        { type: "audioTimeChanged", audioSec: 10 },
        { type: "flush", reason: "flush" },
        { type: "flush", reason: "pagehide" },
      );
      expect(result.state.phase.kind).toBe("ended");
      expect(types(result.events)).not.toContain("checkpoint");
    });

    it("終端の位置の時間の知らせのあとに再生すると、後ろに足した項目へ進む", () => {
      const withNext = run(ended(), {
        type: "insert",
        entries: [fileEntry("extra")],
        at: "end",
      });
      const result = run(
        withNext.state,
        { type: "audioTimeChanged", audioSec: 10 },
        { type: "play" },
      );
      expect(result.state.queue.cursorId).toBe("f-extra");
    });

    it("終端のままの再生は、後ろに足した項目へ移り、無ければ頭から鳴らす", () => {
      const withNext = run(ended(), {
        type: "insert",
        entries: [fileEntry("extra")],
        at: "end",
      });
      const moved = run(withNext.state, { type: "play" });
      expect(moved.state.queue.cursorId).not.toBe("w1t2");

      const played = run(ended(), { type: "play" });
      expect(played.commands).toEqual([{ type: "play" }]);
      expect(run(played.state, { type: "audioPlaying" }).commands).toEqual([
        { type: "seek", audioSec: 0 },
      ]);
    });
  });

  it.each([
    [5, "seek", "w1t1"],
    [3, "load", "w1t0"],
  ] as const)("前へは %d 秒なら %s", (positionSec, command, cursorId) => {
    const result = run(
      playing(wholeEntries(1, 3), "w1t1"),
      { type: "audioTimeChanged", audioSec: positionSec },
      { type: "previous" },
    );
    expect(result.commands[0]?.type).toBe(command);
    expect(result.state.queue.cursorId).toBe(cursorId);
  });

  it("区間トラックの継ぎ目は止めずにシークだけで移る", () => {
    const entries = wholeEntries(1, 2);
    const state = run(
      initialPlaybackState(),
      replace(entries, "w1t0"),
      { answer: [queueWork(1, 2, { segments: true })] },
      ...READY,
    ).state;
    const result = run(state, { type: "audioTimeChanged", audioSec: 10 });
    expect(result.commands).toEqual([
      expect.objectContaining({ type: "load", audioSec: 10, reusesAsset: true }),
    ]);
    expect(statusIn(result.state)).toBe("playing");
  });

  it("A-B リピートは B に達すると A へ戻る", () => {
    const result = run(
      playing(),
      { type: "setAbPoint", point: "b", positionSec: 2 },
      { type: "setAbPoint", point: "a", positionSec: 6 },
      { type: "audioTimeChanged", audioSec: 6.5 },
    );
    expect(result.commands).toEqual([{ type: "seek", audioSec: 2 }]);
    expect(result.state.positionSec).toBe(2);
  });
});

describe("エラー", () => {
  it("読み込めなければ次へ飛ばし、続けて失敗したら止まる", () => {
    const skipped = run(playing(), { type: "audioFailed", error: decodeError });
    expect(types(skipped.events)).toEqual(["checkpoint", "trackFailed", "entered", "queueChanged"]);
    expect(skipped.events[0]).toEqual(expect.objectContaining({ reason: "error" }));
    expect(skipped.events[1]).toEqual(expect.objectContaining({ skipped: true }));
    expect(skipped.state.consecutiveFailures).toBe(1);

    const stopped = run(skipped.state, { type: "audioFailed", error: decodeError });
    expect(statusIn(stopped.state)).toBe("error");
    expect(errorIn(stopped.state)).toEqual({ kind: "engine", error: decodeError });
    expect(stopped.commands).toEqual([]);

    const retried = run(stopped.state, { type: "retry" });
    expect(loadedEntryId(retried.commands)).toBe("w1t1");
    expect(retried.state.consecutiveFailures).toBe(0);
  });

  it("再生できない項目は飛ばして知らせ、連続失敗に数えない", () => {
    const entries = [...wholeEntries(1, 1), ...wholeEntries(2, 2), singleEntry(1, 1)];
    const state = run(
      initialPlaybackState(),
      replace(entries, "w1t0"),
      { answer: [queueWork(1, 3)] },
      ...READY,
      { type: "audioFailed", error: decodeError },
    ).state;
    expect(state.queue.cursorId).toBe("w2t0");
    expect(state.consecutiveFailures).toBe(1);

    const result = run(state, {
      type: "workPrepareFailed",
      requestId: 2,
      workId: "work-2",
      reason: "unavailable",
      message: "not found",
    });
    expect(result.events[0]).toEqual({
      type: "unplayableSkipped",
      entries: entries.slice(1, 3),
    });
    expect(loadedEntryId(result.commands)).toBe("s1t1");
    expect(result.state.consecutiveFailures).toBe(1);
    expect(
      entries.map(
        (entry) => resolveEntry(entry, result.state.preparations.works).kind === "unplayable",
      ),
    ).toEqual([false, true, true, false]);
  });

  it("準備済みの作品に無いトラックも再生できない項目として飛ばす", () => {
    const missing = { ...singleEntry(1, 0, "gone"), trackId: "no-such-track" };
    const result = run(initialPlaybackState(), replace([missing, fileEntry("a.mp3")], "gone"), {
      answer: [queueWork(1, 1)],
    });
    expect(types(result.events)[0]).toBe("unplayableSkipped");
    expect(loadedEntryId(result.commands)).toBe("f-a.mp3");
  });

  it("準備が通信エラーなら飛ばさずに止め、再試行で準備し直す", () => {
    const waiting = run(
      initialPlaybackState(),
      replace([...wholeEntries(1, 1), ...wholeEntries(2, 1)], "w1t0"),
    ).state;
    const failed = run(waiting, {
      type: "workPrepareFailed",
      requestId: 1,
      workId: "work-1",
      reason: "network",
      message: "offline",
    });
    expect(statusIn(failed.state)).toBe("error");
    expect(errorIn(failed.state)).toEqual({ kind: "preparation", message: "offline" });
    expect(failed.state.queue.cursorId).toBe("w1t0");
    expect(failed.commands).toEqual([]);

    const retried = run(failed.state, { type: "retry" });
    expect(retried.commands).toEqual([{ type: "prepareWork", workId: "work-1", requestId: 2 }]);
    expect(statusIn(retried.state)).toBe("loading");
  });
});

describe("遅れて届いた準備の結果", () => {
  /** 作品1を鳴らし、作品2の準備（requestId 2）を待っている */
  function waitingForWork2() {
    const entries = [...wholeEntries(1, 2), ...wholeEntries(2, 2)];
    return run(
      initialPlaybackState(),
      replace(entries, "w1t1"),
      { answer: [queueWork(1, 2)] },
      ...READY,
      { type: "next" },
    ).state;
  }

  it("先回りで準備を頼み、待つ間は前のトラックを止める", () => {
    const entries = [...wholeEntries(1, 2), ...wholeEntries(2, 2)];
    const entered = run(initialPlaybackState(), replace(entries, "w1t1"), {
      answer: [queueWork(1, 2)],
    });
    expect(entered.commands).toContainEqual({
      type: "prepareWork",
      workId: "work-2",
      requestId: 2,
    });
    const moved = run(entered.state, ...READY, { type: "next" });
    expect(moved.commands[0]).toEqual({ type: "pause" });
    expect(moved.state.phase.kind).toBe("awaiting");
    expect(moved.state.queue.cursorId).toBe("w2t0");
  });

  it("待つ間に別の項目へ移ったら、結果は控えるだけで読み込まない", () => {
    const moved = run(waitingForWork2(), { type: "jump", entryId: "w1t0" }).state;
    const late = run(moved, { type: "workPrepared", requestId: 2, work: queueWork(2, 2) });
    expect(late.commands).toEqual([]);
    expect(late.state.queue.cursorId).toBe("w1t0");
    expect(late.state.preparations.works["work-2"]?.status).toBe("ready");
  });

  it("操作をしなければ、待っている結果で読み込む", () => {
    const result = run(waitingForWork2(), {
      type: "workPrepared",
      requestId: 2,
      work: queueWork(2, 2),
    });
    expect(loadedEntryId(result.commands)).toBe("w2t0");
  });

  it.each([
    [
      "頼み直したあとの古い結果",
      (state: PlaybackState) =>
        run(
          state,
          {
            type: "workPrepareFailed",
            requestId: 2,
            workId: "work-2",
            reason: "network",
            message: "offline",
          },
          { type: "retry" },
        ).state,
    ],
    [
      "キューから外した作品の結果",
      (state: PlaybackState) => run(state, { type: "remove", entryIds: ["w2t0", "w2t1"] }).state,
    ],
    [
      "キューを置き換えたあとの結果",
      (state: PlaybackState) =>
        run(state, replace([...wholeEntries(2, 2), ...wholeEntries(3, 1)], "w2t0")).state,
    ],
  ])("%sは捨てる", (_label, after) => {
    const state = after(waitingForWork2());
    const result = run(state, { type: "workPrepared", requestId: 2, work: queueWork(2, 2) });
    expect(result.state).toBe(state);
    expect(result.commands).toEqual([]);
  });

  it("先回りの準備が通信エラーなら、その項目へ移るまで頼み直さない", () => {
    const entries = [...wholeEntries(1, 2), ...wholeEntries(2, 1)];
    const entered = run(
      initialPlaybackState(),
      replace(entries, "w1t1"),
      { answer: [queueWork(1, 2)] },
      ...READY,
    ).state;
    const failed = run(entered, {
      type: "workPrepareFailed",
      requestId: 2,
      workId: "work-2",
      reason: "network",
      message: "offline",
    });
    expect(failed.commands).toEqual([]);
    expect(statusIn(failed.state)).toBe("playing");
    const edited = run(
      failed.state,
      { type: "audioTimeChanged", audioSec: 3 },
      { type: "move", entryIds: ["w1t0"], beforeId: null },
    );
    expect(edited.commands).toEqual([]);
    const reached = run(failed.state, { type: "next" });
    expect(reached.commands).toContainEqual({
      type: "prepareWork",
      workId: "work-2",
      requestId: 3,
    });
  });

  it("前へで移った先が再生できなければ、元の項目へ戻って一時停止で待つ", () => {
    const entries = [...wholeEntries(1, 1), ...wholeEntries(2, 2)];
    const state = run(
      initialPlaybackState(),
      replace(entries, "w2t0"),
      { answer: [queueWork(2, 2)] },
      ...READY,
      { type: "audioTimeChanged", audioSec: 2 },
      { type: "previous" },
    ).state;
    expect(state.phase.kind).toBe("awaiting");
    expect(state.queue.cursorId).toBe("w1t0");
    const result = run(state, {
      type: "workPrepareFailed",
      requestId: 2,
      workId: "work-1",
      reason: "unavailable",
      message: "not found",
    });
    expect(statusIn(result.state)).toBe("paused");
    expect(result.state.queue.cursorId).toBe("w2t0");
    expect(result.state.positionSec).toBe(2);
  });

  it("前へで移った先の準備が通信エラーなら、エラーを閉じると元の項目と秒へ戻る", () => {
    const entries = [...wholeEntries(1, 1), ...wholeEntries(2, 2)];
    const failed = run(
      initialPlaybackState(),
      replace(entries, "w2t0"),
      { answer: [queueWork(2, 2)] },
      ...READY,
      { type: "audioTimeChanged", audioSec: 2 },
      { type: "previous" },
      {
        type: "workPrepareFailed",
        requestId: 2,
        workId: "work-1",
        reason: "network",
        message: "offline",
      },
    ).state;
    expect(statusIn(failed)).toBe("error");
    const result = run(failed, { type: "dismissError" });
    expect(statusIn(result.state)).toBe("paused");
    expect(result.state.queue.cursorId).toBe("w2t0");
    expect(result.state.positionSec).toBe(2);
    expect(result.state.phase).toEqual({ kind: "parked" });
  });
});

describe("準備を待つ間と、飛ばした先の位置", () => {
  it("続きからの秒は狙った項目にだけ使い、飛ばした先は0秒から", () => {
    const entries = [...wholeEntries(2, 1), ...wholeEntries(1, 1)];
    const result = run(initialPlaybackState(), replace(entries, "w2t0", 300), {
      answer: [queueWork(1, 1), { ...queueWork(2, 1), status: "missing" }],
    });
    expect(loads(result.commands)[0]).toEqual(expect.objectContaining({ audioSec: 0 }));
  });

  it("待つ間のシークは、届いたあとの読み込みに効く", () => {
    const waiting = run(initialPlaybackState(), replace(wholeEntries(1, 2), "w1t0"), {
      type: "seek",
      positionSec: 5,
    }).state;
    const loaded = run(waiting, { type: "workPrepared", requestId: 1, work: queueWork(1, 2) });
    expect(loads(loaded.commands)[0]).toEqual(expect.objectContaining({ audioSec: 5 }));
  });

  it.each(["play", "toggle"] as const)(
    "準備の通信エラーで止まっているときの %s は準備を頼み直す",
    (type) => {
      const failed = run(initialPlaybackState(), replace(wholeEntries(1, 1), "w1t0"), {
        type: "workPrepareFailed",
        requestId: 1,
        workId: "work-1",
        reason: "network",
        message: "offline",
      }).state;
      const result = run(failed, { type });
      expect(result.commands).toEqual([{ type: "prepareWork", workId: "work-1", requestId: 2 }]);
      expect(statusIn(result.state)).toBe("loading");
      expect(errorIn(result.state)).toBeNull();
    },
  );

  it("準備の通信エラー中の一時停止はエラーを保ち、そのあとの再生で準備を頼み直す", () => {
    const failed = run(initialPlaybackState(), replace(wholeEntries(1, 1), "w1t0"), {
      type: "workPrepareFailed",
      requestId: 1,
      workId: "work-1",
      reason: "network",
      message: "offline",
    }).state;
    const paused = run(failed, { type: "pause" });
    expect(paused.state).toBe(failed);
    const result = run(paused.state, { type: "play" });
    expect(result.commands).toEqual([{ type: "prepareWork", workId: "work-1", requestId: 2 }]);
  });

  it("読み込みエラーで止まっているとき、現在の行を押すと読み込み直す", () => {
    const stopped = run(playing(wholeEntries(1, 3), "w1t2"), {
      type: "audioFailed",
      error: decodeError,
    }).state;
    expect(statusIn(stopped)).toBe("error");
    const result = run(stopped, { type: "jump", entryId: "w1t2" });
    expect(loadedEntryId(result.commands)).toBe("w1t2");
    expect(errorIn(result.state)).toBeNull();
  });

  it.each([
    [
      "列に無い現在位置は先頭に正す",
      { entries: wholeEntries(1, 2), cursorId: "nope" },
      "w1t0",
      "paused",
    ],
    ["空の列は null", { entries: [], cursorId: "nope" }, null, "idle"],
  ] as const)("復元で%s", (_label, partial, cursorId, status) => {
    const result = run(initialPlaybackState(), {
      type: "restore",
      queue: { ...partial, repeat: "off" },
      positionSec: 0,
    });
    expect(result.state.queue.cursorId).toBe(cursorId);
    expect(statusIn(result.state)).toBe(status);
  });
});

describe("キューの編集と再生", () => {
  it.each([
    ["再生中", READY, "loading", true],
    ["一時停止中", [...READY, { type: "audioPaused" }], "paused", false],
  ] as const)(
    "%sに現在の項目を外すと次の項目へ移って状態を保つ",
    (_label, inputs, status, autoplay) => {
      const state = run(
        initialPlaybackState(),
        replace(wholeEntries(1, 3), "w1t0"),
        { answer: [queueWork(1, 3)] },
        ...inputs,
      ).state;
      const result = run(state, { type: "remove", entryIds: ["w1t0"] });
      expect(loads(result.commands)[0]).toEqual(expect.objectContaining({ autoplay }));
      expect(result.state.queue.cursorId).toBe("w1t1");
      expect(statusIn(result.state)).toBe(status);
    },
  );

  it("並べ替えは再生を止めず、列が変わったことを知らせる", () => {
    const result = run(playing(), { type: "move", entryIds: ["w1t2"], beforeId: "w1t0" });
    expect(result.commands).toEqual([]);
    expect(result.events).toEqual([{ type: "queueChanged", listChanged: true }]);
  });

  it("指定の項目の前へ入れ、その項目が無くなっていれば末尾へ入れる", () => {
    const order = (state: PlaybackState) => state.queue.entries.map((entry) => entry.id);
    const before = run(playing(), {
      type: "insert",
      entries: [singleEntry(2, 0)],
      at: { before: "w1t1" },
    });
    expect(order(before.state)).toEqual(["w1t0", "s2t0", "w1t1", "w1t2"]);
    expect(before.commands.some((command) => command.type === "load")).toBe(false);
    const gone = run(playing(), {
      type: "insert",
      entries: [singleEntry(2, 0)],
      at: { before: "gone" },
    });
    expect(order(gone.state)).toEqual(["w1t0", "w1t1", "w1t2", "s2t0"]);
  });

  it("次に再生の続けた押下は、現在の項目が変わると忘れる", () => {
    const inserted = run(playing(), { type: "insert", entries: [singleEntry(2, 0)], at: "next" });
    expect(inserted.state.nextInsertAnchor).toBe("s2t0");
    expect(run(inserted.state, { type: "next" }).state.nextInsertAnchor).toBeNull();
    const moved = run(inserted.state, { type: "move", entryIds: ["w1t2"], beforeId: "w1t1" });
    expect(moved.state.nextInsertAnchor).toBeNull();
  });

  it("停止はキューを空にし、前のキューに戻すと一時停止で戻る", () => {
    const state = run(playing(wholeEntries(1, 3), "w1t1"), {
      type: "audioTimeChanged",
      audioSec: 6,
    }).state;
    const stopped = run(state, { type: "stop" });
    expect(types(stopped.events)).toEqual(["checkpoint", "queueChanged"]);
    expect(stopped.commands).toEqual([{ type: "pause" }]);
    expect(statusIn(stopped.state)).toBe("idle");
    expect(stopped.state.queue.entries).toEqual([]);

    const restored = run(stopped.state, { type: "restorePrevious" });
    expect(statusIn(restored.state)).toBe("paused");
    expect(restored.state.queue).toBe(state.queue);
    expect(restored.state.positionSec).toBe(6);
    expect(restored.commands).toEqual([{ type: "prepareWork", workId: "work-1", requestId: 2 }]);
    expect(types(restored.events)).toEqual(["queueChanged"]);
    expect(restored.state.previousQueue).toBeNull();

    const prepared = run(restored.state, {
      type: "workPrepared",
      requestId: 2,
      work: queueWork(1, 3),
    }).state;
    expect(durationOf(prepared)).toBe(10);
    expect(prepared.positionSec).toBe(6);
  });

  it("root の再設定で前のキューの控えを捨てる", () => {
    const stopped = run(playing(), { type: "stop" }).state;
    expect(stopped.previousQueue).not.toBeNull();
    expect(run(stopped, { type: "forgetPrevious" }).state.previousQueue).toBeNull();
  });

  it("復元直後に現在の行を押すと、保存した秒から鳴る", () => {
    const queue = { entries: wholeEntries(1, 2), cursorId: "w1t1", repeat: "off" as const };
    const restored = run(
      initialPlaybackState(),
      { type: "restore", queue, positionSec: 12 },
      { type: "workPrepared", requestId: 1, work: queueWork(1, 2) },
    ).state;
    const jumped = run(restored, { type: "jump", entryId: "w1t1" });
    expect(loads(jumped.commands)[0]).toMatchObject({ audioSec: 12, autoplay: true });
  });

  it("置き換えた直前のキューを1段だけ覚える", () => {
    const first = playing();
    const replaced = run(first, replace(wholeEntries(2, 1), "w2t0"), {
      answer: [queueWork(2, 1)],
    }).state;
    expect(replaced.previousQueue?.queue).toBe(first.queue);
    const back = run(replaced, { type: "restorePrevious" }).state;
    expect(back.queue).toBe(first.queue);
    expect(back.previousQueue?.queue).toBe(replaced.queue);
  });

  it("sessionStorage からの復元は一時停止で待ち、記録の出来事を出さない", () => {
    const queue = { entries: wholeEntries(1, 2), cursorId: "w1t1", repeat: "queue" as const };
    const result = run(initialPlaybackState(), { type: "restore", queue, positionSec: 12 });
    expect(statusIn(result.state)).toBe("paused");
    expect(result.state.positionSec).toBe(12);
    expect(result.commands).toEqual([{ type: "prepareWork", workId: "work-1", requestId: 1 }]);
    expect(types(result.events)).toEqual(["queueChanged"]);
    expect(durationOf(result.state)).toBeNull();

    const prepared = run(result.state, {
      type: "workPrepared",
      requestId: 1,
      work: queueWork(1, 2),
    });
    expect(statusIn(prepared.state)).toBe("paused");
    expect(prepared.state.positionSec).toBe(12);
    expect(prepared.commands).toEqual([]);
    expect(prepared.events).toEqual([]);
    expect(durationOf(prepared.state)).toBe(10);
  });
});
