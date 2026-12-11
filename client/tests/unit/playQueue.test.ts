import { describe, expect, it } from "vitest";
import { toWorkExpansion, workspacePath, type Work } from "@mimimilli/shared";
import {
  appendEntries,
  emptyQueue,
  entryIdsAfterCursor,
  headingRuns,
  insertNext,
  moveEntries,
  moveToNext,
  planWholeWork,
  pruneHeadingKeys,
  removeEntries,
  trackRowTarget,
  type Queue,
  type QueueEntry,
} from "../../src/entities/player/model/queue";
import {
  fileEntry,
  queueWork,
  singleEntry,
  trackId,
  trackLabelOf,
  variantId,
  wholeEntries,
} from "../helpers/playQueueFixtures";
import { testUuid } from "../helpers/builders";

function queue(entries: QueueEntry[], cursorId: string | null = entries[0]?.id ?? null): Queue {
  return { entries, cursorId, repeat: "off" };
}

const ids = (q: Queue) => q.entries.map((entry) => entry.id);

describe("キューへ足す", () => {
  it("次に再生は現在の項目の直後に入り、続けて押すと押した順に並ぶ", () => {
    const base = queue(wholeEntries(1, 3), "w1t0");
    const first = insertNext(base, [singleEntry(2, 0)], null);
    expect(ids(first.queue)).toEqual(["w1t0", "s2t0", "w1t1", "w1t2"]);
    const second = insertNext(first.queue, wholeEntries(3, 2), first.anchor);
    expect(ids(second.queue)).toEqual(["w1t0", "s2t0", "w3t0", "w3t1", "w1t1", "w1t2"]);
    expect(second.anchor).toBe("w3t1");
  });

  it("覚えた場所が現在の項目より前なら、現在の項目の直後に入る", () => {
    const base = queue(wholeEntries(1, 3), "w1t2");
    const result = insertNext(base, [singleEntry(2, 0)], "w1t0");
    expect(ids(result.queue)).toEqual(["w1t0", "w1t1", "w1t2", "s2t0"]);
  });

  it.each([
    ["次に再生", (q: Queue, added: QueueEntry[]) => insertNext(q, added, null).queue],
    ["末尾に追加", appendEntries],
  ])("空のキューへの%sは先頭を現在位置にする", (_label, add) => {
    const result = add(emptyQueue(), wholeEntries(1, 2));
    expect(ids(result)).toEqual(["w1t0", "w1t1"]);
    expect(result.cursorId).toBe("w1t0");
  });

  it("キューの中の項目の「次に再生」は、現在の直後か直前に入れた項目の後ろへ動かす", () => {
    const base = queue([...wholeEntries(1, 3), singleEntry(2, 0), singleEntry(3, 0)], "w1t0");
    const first = moveToNext(base, ["s3t0"], null);
    expect(ids(first.queue)).toEqual(["w1t0", "s3t0", "w1t1", "w1t2", "s2t0"]);
    const second = moveToNext(first.queue, ["s2t0"], first.anchor);
    expect(ids(second.queue)).toEqual(["w1t0", "s3t0", "s2t0", "w1t1", "w1t2"]);
    expect(second.anchor).toBe("s2t0");
    const current = moveToNext(second.queue, ["w1t0"], second.anchor);
    expect(current.queue).toBe(second.queue);
  });

  it("末尾に追加は列の最後に足し、現在位置は変えない", () => {
    const result = appendEntries(queue(wholeEntries(1, 2), "w1t1"), [fileEntry("a.mp3")]);
    expect(ids(result)).toEqual(["w1t0", "w1t1", "f-a.mp3"]);
    expect(result.cursorId).toBe("w1t1");
  });
});

describe("並べ替え", () => {
  const entries = [...wholeEntries(1, 3), singleEntry(2, 0), ...wholeEntries(3, 2)];
  it.each([
    ["1行を前へ", ["w1t2"], "w1t0", ["w1t2", "w1t0", "w1t1", "s2t0", "w3t0", "w3t1"]],
    ["1行を末尾へ", ["w1t0"], null, ["w1t1", "w1t2", "s2t0", "w3t0", "w3t1", "w1t0"]],
    [
      "見出し単位で前へ",
      ["w3t0", "w3t1"],
      "w1t0",
      ["w3t0", "w3t1", "w1t0", "w1t1", "w1t2", "s2t0"],
    ],
    ["動かす行の中を落とし先にすると何もしない", ["w1t0", "w1t1"], "w1t1", ids(queue(entries))],
  ] as const)("%s", (_label, moving, beforeId, expected) => {
    const result = moveEntries(queue(entries), moving, beforeId);
    expect(ids(result)).toEqual(expected);
  });

  it("動かしても印と現在位置は変わらない", () => {
    const base = queue(entries, "w1t1");
    const result = moveEntries(base, ["w1t2"], null);
    expect(result.cursorId).toBe("w1t1");
    expect(result.entries.find((entry) => entry.id === "w1t2")).toBe(entries[2]);
  });

  it("見出しは同じ作品が続くところでまとまり、割り込みのあと同じ作品がもう一度出る", () => {
    const interrupted = [
      ...wholeEntries(1, 1),
      singleEntry(2, 0),
      ...wholeEntries(1, 3).slice(1),
      fileEntry("a"),
      fileEntry("b"),
      { ...fileEntry("c"), path: workspacePath("other/c") },
    ];
    expect(headingRuns(interrupted)).toEqual([
      { id: "w1t0", collapseKey: "whole:g1", workId: "work-1", folder: null, entryIds: ["w1t0"] },
      { id: "s2t0", collapseKey: "entry:s2t0", workId: "work-2", folder: null, entryIds: ["s2t0"] },
      {
        id: "w1t1",
        collapseKey: "whole:g1",
        workId: "work-1",
        folder: null,
        entryIds: ["w1t1", "w1t2"],
      },
      {
        id: "f-a",
        collapseKey: "entry:f-a",
        workId: null,
        folder: "dir",
        entryIds: ["f-a", "f-b"],
      },
      { id: "f-c", collapseKey: "entry:f-c", workId: null, folder: "other", entryIds: ["f-c"] },
    ]);
  });

  it("消えたまとまりの鍵は外れる", () => {
    const entries = wholeEntries(1, 3);
    const [first] = headingRuns(entries);
    const keys = new Set([first!.collapseKey, "whole:gone"]);
    expect(pruneHeadingKeys(keys, entries)).toEqual(new Set([first!.collapseKey]));
    expect(pruneHeadingKeys(keys, [])).toEqual(new Set());
  });
});

describe("外す", () => {
  const entries = wholeEntries(1, 4);
  it.each([
    ["現在の項目以外", "w1t1", ["w1t3"], false, "kept", "w1t1", ["w1t0", "w1t1", "w1t2"]],
    ["現在の項目は次へ移る", "w1t1", ["w1t1", "w1t2"], false, "advanced", "w1t3", ["w1t0", "w1t3"]],
    [
      "最後の現在の項目は残った最後へ",
      "w1t3",
      ["w1t3"],
      false,
      "fellBack",
      "w1t2",
      ["w1t0", "w1t1", "w1t2"],
    ],
    [
      "キュー全体のリピートなら先頭へ回る",
      "w1t3",
      ["w1t3"],
      true,
      "advanced",
      "w1t0",
      ["w1t0", "w1t1", "w1t2"],
    ],
    ["全部外すと空", "w1t0", ["w1t0", "w1t1", "w1t2", "w1t3"], false, "emptied", null, []],
  ] as const)("%s", (_label, cursorId, removing, wrap, cursor, nextCursor, rest) => {
    const result = removeEntries(queue(entries, cursorId), removing, wrap);
    expect(result.cursor).toBe(cursor);
    expect(result.queue.cursorId).toBe(nextCursor);
    expect(ids(result.queue)).toEqual(rest);
  });

  it("この後を外すのは現在の項目より後ろ", () => {
    expect(entryIdsAfterCursor(queue(entries, "w1t1"))).toEqual(["w1t2", "w1t3"]);
  });
});

describe("作品ページのトラック行", () => {
  const groupA = wholeEntries(1, 3, "gA");
  const groupB = wholeEntries(1, 3, "gB").map((entry) => ({ ...entry, id: `b-${entry.id}` }));
  it.each([
    ["同じ作品のまるごとで同じ groupId にあれば移る", queue([...groupA], "w1t0"), 2, "w1t2"],
    [
      "割り込みのあとでも同じ groupId なら移る",
      queue([groupA[0]!, singleEntry(2, 0), groupA[1]!], "w1t0"),
      1,
      "w1t1",
    ],
    [
      "同じ作品の別の groupId の行には移らない",
      queue([groupA[0]!, ...groupB.slice(1)], "w1t0"),
      2,
      null,
    ],
    ["現在が単独のトラックなら置き換える", queue([singleEntry(1, 0), ...groupA], "s1t0"), 1, null],
    ["現在が別の作品なら置き換える", queue([...wholeEntries(2, 2), ...groupA], "w2t0"), 1, null],
    ["空のキューなら置き換える", emptyQueue(), 0, null],
  ] as const)("%s", (_label, q, trackIndex, expected) => {
    expect(trackRowTarget(q, "work-1", trackId(1, trackIndex))).toBe(expected);
  });
});

describe("planWholeWork", () => {
  let n = 0;
  const options = { groupId: "g", newId: () => `e${n++}` };
  const otherVariant = testUuid(999);
  const expand = (work: Work) => toWorkExpansion(work, { kind: "default" });

  it.each([
    ["先頭から", queueWork(1, 3), { kind: "head" }, 0, 0, "head"],
    ["トラック行から", queueWork(1, 3), { kind: "track", trackId: trackId(1, 2) }, 2, 0, "track"],
    [
      "トラック行の1曲目は先頭から",
      queueWork(1, 3),
      { kind: "track", trackId: trackId(1, 0) },
      0,
      0,
      "head",
    ],
    [
      "続きから",
      queueWork(1, 3, {
        resume: { variantId: variantId(1), trackId: trackId(1, 1), offsetSec: 42 },
      }),
      { kind: "resume" },
      1,
      42,
      "resume",
    ],
    [
      "たどれない続きからは先頭",
      queueWork(1, 3, {
        resume: { variantId: otherVariant, trackId: trackId(1, 1), offsetSec: 42 },
      }),
      { kind: "resume" },
      0,
      0,
      "head",
    ],
  ] as const)("%s", (_label, work, start, cursorIndex, positionSec, startedFrom) => {
    const plan = planWholeWork(expand(work), start, options);
    expect(plan.entries.map((entry) => entry.trackId)).toEqual([0, 1, 2].map((i) => trackId(1, i)));
    expect(plan.entries.map((entry) => entry.whole?.final)).toEqual([false, false, true]);
    expect(plan.entries.every((entry) => entry.whole?.startedFrom === startedFrom)).toBe(true);
    expect(plan.entries[1]!.label).toEqual(trackLabelOf(1, 1));
    expect(plan.cursorId).toBe(plan.entries[cursorIndex]!.id);
    expect(plan.positionSec).toBe(positionSec);
  });

  it("トラックが無ければ始める項目も無い", () => {
    const plan = planWholeWork(expand(queueWork(1, 0)), { kind: "head" }, options);
    expect(plan.entries).toEqual([]);
    expect(plan.cursorId).toBeNull();
  });
});
