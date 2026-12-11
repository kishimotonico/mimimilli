import assert from "node:assert/strict";
import { test } from "node:test";
import { chooseVariant, toWorkExpansion, type ExpansionSource } from "@mimimilli/shared";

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

function work(
  defaultVariantId: string | null,
  resume: ExpansionSource["resume"] = null,
): ExpansionSource {
  return {
    id: "w1",
    title: "作品",
    cover: { image: "c.jpg", dimensions: { width: 1, height: 1 }, version: "v1" },
    status: "ok",
    resume,
    defaultVariantId,
    variants: [variant(OTHER_ID, ["o1"]), variant(DEFAULT_ID, ["t1", "t2", "t3"])],
  };
}

const idsOf = (choice: Parameters<typeof chooseVariant>[1], source = work(DEFAULT_ID)) =>
  chooseVariant(source, choice)?.id ?? null;

test("chooseVariant: 既定・指定・トラックを含む構成・続きからの構成を選ぶ", () => {
  assert.equal(idsOf({ kind: "default" }), DEFAULT_ID);
  assert.equal(idsOf({ kind: "default" }, work(null)), OTHER_ID);
  assert.equal(idsOf({ kind: "default" }, work("missing")), null);
  assert.equal(idsOf({ kind: "id", variantId: OTHER_ID }), OTHER_ID);
  assert.equal(idsOf({ kind: "id", variantId: "missing" }), null);
  assert.equal(idsOf({ kind: "containing", trackId: "o1" }), OTHER_ID);
  assert.equal(idsOf({ kind: "containing", trackId: "missing" }), null);
  const resumed = work(DEFAULT_ID, { variantId: OTHER_ID, trackId: "o1", offsetSec: 3 });
  assert.equal(idsOf({ kind: "resume" }, resumed), OTHER_ID);
  const stale = work(DEFAULT_ID, { variantId: OTHER_ID, trackId: "t1", offsetSec: 3 });
  assert.equal(idsOf({ kind: "resume" }, stale), DEFAULT_ID);
  assert.equal(idsOf({ kind: "resume" }), DEFAULT_ID);
});

test("toWorkExpansion: 選んだ構成のトラックに番号を振り、題・カバーの版・状態・続きからを添える", () => {
  const expansion = toWorkExpansion(work(DEFAULT_ID), { kind: "default" });
  assert.deepEqual(
    { ...expansion, tracks: expansion.tracks.slice(0, 1) },
    {
      workId: "w1",
      found: true,
      title: "作品",
      coverVersion: "v1",
      status: "ok",
      resume: null,
      variantId: DEFAULT_ID,
      isDefaultVariant: true,
      tracks: [{ id: "t1", title: "title-t1", number: 1, durationSec: 10 }],
    },
  );
  assert.equal(
    toWorkExpansion(work(DEFAULT_ID), { kind: "id", variantId: OTHER_ID }).isDefaultVariant,
    false,
  );
  const picked = toWorkExpansion(work(DEFAULT_ID), {
    kind: "tracks",
    trackIds: ["t3", "o1", "missing", "t3"],
  });
  assert.equal(picked.variantId, null);
  assert.deepEqual(
    picked.tracks.map((track) => [track.id, track.number]),
    [
      ["t3", 3],
      ["o1", 1],
    ],
  );
  const missing = toWorkExpansion(work(DEFAULT_ID), { kind: "id", variantId: "missing" });
  assert.equal(missing.variantId, null);
  assert.deepEqual(missing.tracks, []);
});
