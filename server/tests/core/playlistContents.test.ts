import assert from "node:assert/strict";
import { test } from "node:test";
import type { ItemRef, PlaylistDetail } from "@mimimilli/shared";
import { toPlaylistContents } from "../../src/core/playlistContents.ts";
import type { ReadableWork } from "../../src/core/workExpansion.ts";

const VARIANT = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

function track(id: string, durationSec: number | null) {
  return {
    id,
    title: `title-${id}`,
    file: `${id}.wav`,
    durationSec,
    durationKind: durationSec === null ? ("unprobed" as const) : ("resolved" as const),
  };
}

function work(
  id: string,
  tracks: ReturnType<typeof track>[],
  overrides: Partial<ReadableWork> = {},
): ReadableWork {
  return {
    id,
    title: `作品-${id}`,
    cover: null,
    status: "ok",
    resume: null,
    defaultVariantId: VARIANT,
    variants: [{ id: VARIANT, name: "default", tracks }],
    tags: [],
    ...overrides,
  } as ReadableWork;
}

function contents(refs: ItemRef[], works: ReadableWork[]) {
  const detail: PlaylistDetail = {
    id: "p",
    name: "p",
    position: 0,
    pinned: false,
    hidden: false,
    createdAt: "2026-01-01T00:00:00.000Z",
    lastAddedAt: null,
    items: refs.map((ref, i) => ({ id: `i${i}`, ref, addedAt: "2026-01-01T00:00:00.000Z" })),
  };
  const byId = new Map(works.map((w) => [w.id, w]));
  return toPlaylistContents(
    detail,
    (ids) => new Map(ids.flatMap((id) => (byId.has(id) ? [[id, byId.get(id)!]] : []))),
  );
}

test("work_error は status が error の作品、work_missing は track_missing より優先される", () => {
  const { items } = contents(
    [
      { kind: "work", workId: "e" },
      { kind: "track", workId: "e", trackId: "x" },
      { kind: "track", workId: "m", trackId: "nope" },
    ],
    [
      work("e", [track("t", 10)], { status: "error" }),
      work("m", [track("t", 10)], { status: "missing" }),
    ],
  );
  assert.deepEqual(
    items.map((item) => item.state),
    ["work_error", "work_error", "work_missing"],
  );
});

test("読めなかった作品（保存値が読めないものも）は unknown_work で、事実は null", () => {
  const { items } = contents([{ kind: "work", workId: "gone" }], []);
  assert.equal(items[0]!.state, "unknown_work");
  assert.equal(items[0]!.work, null);
  assert.equal(items[0]!.trackCount, null);
  assert.equal(items[0]!.durationSec, null);
});

test("作品の長さは全トラックが分かるときだけ。分からなければ null", () => {
  const { items } = contents(
    [
      { kind: "work", workId: "known" },
      { kind: "work", workId: "unknown" },
    ],
    [
      work("known", [track("a", 10), track("b", 20)]),
      work("unknown", [track("a", 10), track("b", null)]),
    ],
  );
  assert.deepEqual([items[0]!.trackCount, items[0]!.durationSec], [2, 30]);
  assert.deepEqual([items[1]!.trackCount, items[1]!.durationSec], [2, null]);
});

test("トラックが0件の作品まるごとの項目は no_tracks で、trackCount 0・長さ null", () => {
  const { items } = contents(
    [
      { kind: "work", workId: "empty" },
      { kind: "work", workId: "emptyMissing" },
    ],
    [work("empty", []), work("emptyMissing", [], { status: "missing" })],
  );
  assert.equal(items[0]!.state, "no_tracks");
  assert.deepEqual([items[0]!.trackCount, items[0]!.durationSec], [0, null]);
  assert.equal(items[1]!.state, "work_missing");
});

test("同じ作品の行は展開を共有し、結果は行ごとに正しく配られる", () => {
  const tracks = [track("a", 10), track("b", 20), track("c", 30)];
  const { items } = contents(
    [
      { kind: "work", workId: "w" },
      { kind: "track", workId: "w", trackId: "c" },
      { kind: "track", workId: "w", trackId: "a" },
      { kind: "track", workId: "w", trackId: "c" },
      { kind: "work", workId: "w" },
      { kind: "track", workId: "w", trackId: "nope" },
    ],
    [work("w", tracks)],
  );
  assert.deepEqual(
    items.map((item) => [item.state, item.track?.title ?? null, item.durationSec]),
    [
      ["ok", null, 60],
      ["ok", "title-c", 30],
      ["ok", "title-a", 10],
      ["ok", "title-c", 30],
      ["ok", null, 60],
      ["track_missing", null, null],
    ],
  );
  assert.equal(items[1]!.track?.number, 3);
});
