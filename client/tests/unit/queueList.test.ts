import { describe, expect, it } from "vitest";
import {
  buildQueueList,
  currentItemIndex,
  dropBeforeId,
  type QueueHeadingItem,
  type QueueListItem,
} from "../../src/features/player/model/queueList";
import { headingRuns } from "../../src/entities/player/model/queue";
import { fileEntry, singleEntry, wholeEntries } from "../helpers/playQueueFixtures";

const entries = [
  ...wholeEntries(1, 2),
  singleEntry(2, 0),
  ...wholeEntries(1, 3).slice(2),
  fileEntry("a"),
  fileEntry("b"),
];

const shape = (items: QueueListItem[]) =>
  items.map((item) =>
    item.kind === "heading"
      ? `H:${item.key}${item.open ? "" : "-"}${item.current ? `@${item.current.id}` : ""}${item.allPlayed ? "!" : ""}`
      : `${item.entry.id}:${item.ordinal}:${item.position}`,
  );

describe("キューの一覧", () => {
  it("入り方に関わらず、同じ作品が続くところを見出しでまとめ、行に現在との前後を付ける", () => {
    expect(shape(buildQueueList(entries, "s2t0", new Set()))).toEqual([
      "H:w1t0!",
      "w1t0:1:played",
      "w1t1:2:played",
      "H:s2t0@s2t0",
      "s2t0:1:current",
      "H:w1t2",
      "w1t2:1:upcoming",
      "H:f-a",
      "f-a:1:upcoming",
      "f-b:2:upcoming",
    ]);
  });

  it("閉じた見出しは行を出さず、現在の行を含めば見出しが現在の項目を持つ", () => {
    const items = buildQueueList(entries, "w1t1", new Set(["whole:g1", "entry:f-a"]));
    expect(shape(items)).toEqual([
      "H:w1t0-@w1t1",
      "H:s2t0",
      "s2t0:1:upcoming",
      "H:w1t2-",
      "H:f-a-",
    ]);
    expect(currentItemIndex(items)).toBe(0);
    expect(currentItemIndex(buildQueueList(entries, "w1t1", new Set()))).toBe(2);
  });

  it("割り込みで二分された同じ groupId の見出しは、別の識別子で同じ開閉の鍵を持つ", () => {
    const items = buildQueueList(entries, "s2t0", new Set());
    const headings = items.filter((item): item is QueueHeadingItem => item.kind === "heading");
    const first = headings[0]!;
    const second = headings[2]!;
    expect([first!.key, second!.key]).toEqual(["w1t0", "w1t2"]);
    expect([first!.collapseKey, second!.collapseKey]).toEqual(["whole:g1", "whole:g1"]);
    expect(new Set(items.map((item) => item.key)).size).toBe(items.length);
    expect(dropBeforeId(entries, second!, "before")).toBe("w1t2");
    expect(dropBeforeId(entries, first!, "before")).toBe("w1t0");
  });

  it("まとまりの先頭を外しても、残りに作品まるごとがあれば鍵は変わらない", () => {
    const mixed = [...wholeEntries(1, 2), singleEntry(1, 2)];
    expect(headingRuns(mixed.slice(1))[0]!.collapseKey).toBe("whole:g1");
    expect(headingRuns([singleEntry(1, 0), ...wholeEntries(1, 1)])[0]!.collapseKey).toBe(
      "whole:g1",
    );
  });

  it("空のキューは何も出さない", () => {
    expect(buildQueueList([], null, new Set())).toEqual([]);
  });
});

describe("落とした先", () => {
  const ids = (open: boolean) =>
    buildQueueList(entries, "w1t0", open ? new Set() : new Set(["whole:g1"]));
  const find = (items: QueueListItem[], key: string) =>
    items.find((item) => (item.kind === "heading" ? `H:${item.key}` : item.entry.id) === key)!;

  it.each([
    ["行の前", true, "w1t1", "before", "w1t1"],
    ["行の後ろ", true, "w1t1", "after", "s2t0"],
    ["最後の行の後ろは末尾", true, "f-b", "after", null],
    ["見出しの前", true, "H:s2t0", "before", "s2t0"],
    ["開いた見出しの後ろは最初の行の前", true, "H:w1t0", "after", "w1t0"],
    ["閉じた見出しの後ろはまとまりの後ろ", false, "H:w1t0", "after", "s2t0"],
  ] as const)("%s", (_label, open, key, edge, expected) => {
    expect(dropBeforeId(entries, find(ids(open), key), edge)).toBe(expected);
  });
});
