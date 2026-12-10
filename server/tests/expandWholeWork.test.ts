import assert from "node:assert/strict";
import { test } from "node:test";
import { expandWholeWork, type WholeWorkSource } from "@mimimilli/shared";

const DEFAULT_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

function variant(id: string, trackIds: string[]) {
  return {
    id,
    name: id,
    tracks: trackIds.map((trackId) => ({
      id: trackId,
      title: `title-${trackId}`,
      file: `${trackId}.wav`,
      durationSec: 10,
      durationKind: "resolved" as const,
    })),
  };
}

function work(defaultVariantId: string | null): WholeWorkSource {
  return {
    id: "w1",
    title: "作品",
    defaultVariantId,
    variants: [variant(OTHER_ID, ["o1"]), variant(DEFAULT_ID, ["t1", "t2", "t3"])],
  };
}

test("expandWholeWork: 既定の構成を選び、全行に同じ印を付けて最後だけ final にする", () => {
  const items = expandWholeWork(work(DEFAULT_ID), { groupId: "g1", via: "work" });
  assert.deepEqual(
    items.map((item) => [item.trackId, item.whole.final]),
    [
      ["t1", false],
      ["t2", false],
      ["t3", true],
    ],
  );
  assert.ok(items.every((item) => item.whole.groupId === "g1" && item.whole.via === "work"));
  assert.deepEqual(items[0], {
    workId: "w1",
    trackId: "t1",
    whole: { groupId: "g1", final: false, via: "work" },
    label: { title: "title-t1", workTitle: "作品" },
  });
});

test("expandWholeWork: 既定が無ければ先頭、指定の構成があればそれ、見つからなければ空", () => {
  const head = expandWholeWork(work(null), { groupId: "g", via: "work" });
  assert.deepEqual(
    head.map((item) => [item.trackId, item.whole.final]),
    [["o1", true]],
  );
  const chosen = expandWholeWork(work(OTHER_ID), {
    groupId: "g",
    via: "resume",
    variantId: DEFAULT_ID,
  });
  assert.deepEqual(
    chosen.map((item) => item.trackId),
    ["t1", "t2", "t3"],
  );
  assert.deepEqual(expandWholeWork(work("missing"), { groupId: "g", via: "work" }), []);
  assert.deepEqual(
    expandWholeWork(work(DEFAULT_ID), { groupId: "g", via: "work", variantId: "missing" }),
    [],
  );
});
