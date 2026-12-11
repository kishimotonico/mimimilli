// 再生履歴の消去・書き戻しが real/fixture 両 adapter で同じ意味になることを HTTP 経由で縛る。
import assert from "node:assert/strict";
import { playHistorySchema } from "@mimimilli/shared";
import { worksPost } from "./helpers/libraryApi.ts";
import { defineContract, type ContractHarness } from "./helpers/contractHarness.ts";

const contract = defineContract({
  works: [
    { key: "played", title: "再生済み" },
    { key: "other", title: "別の作品" },
  ],
});

async function detail(harness: ContractHarness, key: string) {
  const { status, body } = await harness.json(`/api/works/${harness.workId(key)}`);
  assert.equal(status, 200);
  return body;
}

async function play(harness: ContractHarness, key: string) {
  const work = await detail(harness, key);
  const variant = work.variants[0];
  const resume = { variantId: variant.id, trackId: variant.tracks[0].id, offsetSec: 0.5 };
  const id = harness.workId(key);
  assert.equal((await harness.send("POST", `/api/works/${id}/resume`, resume)).status, 204);
  assert.equal((await harness.send("POST", `/api/works/${id}/last-played`)).status, 200);
  return resume;
}

contract("last-played の応答は、保存した最終再生日時そのもの", async (harness) => {
  const id = harness.workId("played");

  const touched = await harness.send("POST", `/api/works/${id}/last-played`);

  assert.equal(touched.status, 200);
  assert.equal(typeof touched.body.lastPlayedAt, "string");
  assert.equal((await detail(harness, "played")).lastPlayedAt, touched.body.lastPlayedAt);
  const missing = await harness.send("POST", `/api/works/${crypto.randomUUID()}/last-played`);
  assert.equal(missing.status, 404);
});

contract("再生履歴を消すと再開位置と最後に再生が空になり、消す前の値を返す", async (harness) => {
  const resume = await play(harness, "played");
  await play(harness, "other");
  const before = await detail(harness, "played");
  assert.ok(before.lastPlayedAt);

  const cleared = await harness.send(
    "DELETE",
    `/api/works/${harness.workId("played")}/play-history`,
  );
  assert.equal(cleared.status, 200);
  const previous = playHistorySchema.parse(cleared.body);
  assert.deepEqual(previous, {
    resume,
    lastPlayedAt: before.lastPlayedAt,
    lastCompletedAt: null,
  });

  const after = await detail(harness, "played");
  assert.equal(after.resume, null);
  assert.equal(after.lastPlayedAt, null);

  const other = await detail(harness, "other");
  assert.ok(other.resume);
  assert.ok(other.lastPlayedAt);
});

contract("消した値を PUT で書き戻すと消す前の状態に戻る", async (harness) => {
  await play(harness, "played");
  const before = await detail(harness, "played");
  const path = `/api/works/${harness.workId("played")}/play-history`;
  const { body: previous } = await harness.send("DELETE", path);
  assert.equal((await harness.send("PUT", path, previous)).status, 204);
  const after = await detail(harness, "played");
  assert.deepEqual(after.resume, before.resume);
  assert.equal(after.lastPlayedAt, before.lastPlayedAt);
});

contract("履歴の無い作品を消しても成功し、空の値を返す。書き戻しでも空のまま", async (harness) => {
  const path = `/api/works/${harness.workId("played")}/play-history`;
  const cleared = await harness.send("DELETE", path);
  assert.equal(cleared.status, 200);
  assert.deepEqual(cleared.body, { resume: null, lastPlayedAt: null, lastCompletedAt: null });
  assert.equal((await harness.send("PUT", path, cleared.body)).status, 204);
  const after = await detail(harness, "played");
  assert.equal(after.resume, null);
  assert.equal(after.lastPlayedAt, null);
});

contract("消した後の保存で再開位置と最後に再生が再び作られる", async (harness) => {
  await play(harness, "played");
  await harness.send("DELETE", `/api/works/${harness.workId("played")}/play-history`);
  const resume = await play(harness, "played");
  const after = await detail(harness, "played");
  assert.deepEqual(after.resume, resume);
  assert.ok(after.lastPlayedAt);
});

contract("存在しない作品は404、書き戻しの不正な再開位置は400", async (harness) => {
  const missing = "/api/works/00000000-0000-4000-8000-ffffffffffff/play-history";
  assert.equal((await harness.send("DELETE", missing)).status, 404);
  assert.equal(
    (
      await harness.send("PUT", missing, {
        resume: null,
        lastPlayedAt: null,
        lastCompletedAt: null,
      })
    ).status,
    404,
  );

  const path = `/api/works/${harness.workId("played")}/play-history`;
  const invalid = {
    resume: { variantId: crypto.randomUUID(), trackId: crypto.randomUUID(), offsetSec: 1 },
    lastPlayedAt: null,
    lastCompletedAt: null,
  };
  assert.equal((await harness.send("PUT", path, invalid)).status, 400);
  assert.equal((await harness.send("PUT", path, { resume: null })).status, 400);
  for (const lastPlayedAt of ["foo", "2026-06-01T21:00:00+09:00"]) {
    assert.equal((await harness.send("PUT", path, { resume: null, lastPlayedAt })).status, 400);
  }
});

contract("聴了を記録すると日時が付き、続きからが消え、最後に再生は残る", async (harness) => {
  const id = harness.workId("played");
  await play(harness, "played");
  await play(harness, "other");
  const before = await detail(harness, "played");

  const done = await harness.send("POST", `/api/works/${id}/completion`);

  assert.equal(done.status, 200);
  assert.equal(typeof done.body.lastCompletedAt, "string");
  const after = await detail(harness, "played");
  assert.equal(after.lastCompletedAt, done.body.lastCompletedAt);
  assert.equal(after.resume, null);
  assert.equal(after.lastPlayedAt, before.lastPlayedAt);
  const list = await harness.json(...worksPost({ sort: "added-desc" }));
  const item = list.body.items.find((w: { id: string }) => w.id === id);
  assert.equal(item.lastCompletedAt, done.body.lastCompletedAt);
  const other = await detail(harness, "other");
  assert.ok(other.resume);
  assert.equal(other.lastCompletedAt, null);
  assert.equal(
    (await harness.send("POST", `/api/works/${crypto.randomUUID()}/completion`)).status,
    404,
  );
});

contract("聴了の日時は再生履歴の消去で消え、書き戻しで元に戻る", async (harness) => {
  const id = harness.workId("played");
  const path = `/api/works/${id}/play-history`;
  await play(harness, "played");
  const done = await harness.send("POST", `/api/works/${id}/completion`);
  await play(harness, "played");

  const cleared = await harness.send("DELETE", path);
  assert.equal(playHistorySchema.parse(cleared.body).lastCompletedAt, done.body.lastCompletedAt);
  assert.equal((await detail(harness, "played")).lastCompletedAt, null);

  assert.equal((await harness.send("PUT", path, cleared.body)).status, 204);
  const restored = await detail(harness, "played");
  assert.equal(restored.lastCompletedAt, done.body.lastCompletedAt);
  assert.deepEqual(restored.resume, cleared.body.resume);
  assert.equal((await harness.send("PUT", path, { resume: null, lastPlayedAt: null })).status, 400);
});
