// POST /api/works/expansion を real/fixture 両 adapter の HTTP で同じ期待値に通す（ADR-0052）。
import assert from "node:assert/strict";
import { WORK_EXPANSION_MAX_WORKS } from "@mimimilli/shared";
import { defineContract } from "./helpers/contractHarness.ts";

const contract = defineContract(
  {
    works: [
      { key: "a", title: "あ", cover: true },
      { key: "b", title: "い" },
    ],
  },
  { shared: true },
);

const MISSING = "00000000-0000-4000-8000-ffffffffffff";

contract(
  "要求と同じ順で、作品ごとの題・カバーの版・状態・構成・トラックを返す",
  async (harness) => {
    const a = harness.workId("a");
    const b = harness.workId("b");
    const res = await harness.send("POST", "/api/works/expansion", {
      works: [
        { workId: b, variant: { kind: "default" } },
        { workId: MISSING, variant: { kind: "default" } },
        { workId: a, variant: { kind: "resume" } },
        { workId: b, variant: { kind: "default" } },
      ],
    });
    assert.equal(res.status, 200);
    const [first, missing, second, again] = res.body.works;
    assert.equal(res.body.works.length, 4);
    assert.deepEqual(missing, { workId: MISSING, found: false });
    assert.deepEqual(again, first);
    assert.equal(first.workId, b);
    assert.equal(first.title, "い");
    assert.equal(first.coverVersion, null);
    assert.equal(first.status, "ok");
    assert.equal(first.resume, null);
    assert.equal(typeof first.variantId, "string");
    assert.equal(first.tracks.length, 1);
    assert.equal(first.tracks[0].number, 1);
    assert.equal(second.workId, a);
    assert.equal(second.title, "あ");
    assert.equal(typeof second.coverVersion, "string");
  },
);

contract("構成は指定の ID かトラックを含むもので選び、無ければ構成なしで返す", async (harness) => {
  const a = harness.workId("a");
  const expand = async (variant: unknown) =>
    (await harness.send("POST", "/api/works/expansion", { works: [{ workId: a, variant }] })).body
      .works[0];
  const base = await expand({ kind: "default" });
  const trackId = base.tracks[0].id;
  assert.deepEqual(await expand({ kind: "id", variantId: base.variantId }), base);
  assert.deepEqual(await expand({ kind: "containing", trackId }), base);
  const none = await expand({ kind: "id", variantId: MISSING });
  assert.equal(none.variantId, null);
  assert.deepEqual(none.tracks, []);
  const picked = await expand({ kind: "tracks", trackIds: [trackId, MISSING, trackId] });
  assert.equal(picked.variantId, null);
  assert.deepEqual(picked.tracks, [base.tracks[0]]);
  const empty = await harness.send("POST", "/api/works/expansion", {
    works: [{ workId: a, variant: { kind: "tracks", trackIds: [] } }],
  });
  assert.equal(empty.status, 400);
});

contract("空の列と、上限を超える数は 400", async (harness) => {
  const over = Array.from({ length: WORK_EXPANSION_MAX_WORKS + 1 }, () => ({
    workId: harness.workId("a"),
    variant: { kind: "default" },
  }));
  for (const works of [[], over]) {
    const res = await harness.send("POST", "/api/works/expansion", { works });
    assert.equal(res.status, 400);
  }
});
