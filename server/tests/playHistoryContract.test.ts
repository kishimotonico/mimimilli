// 再生履歴の消去・書き戻しが real/fixture 両 adapter で同じ意味になることを HTTP 経由で縛る。
import assert from "node:assert/strict";
import { playHistorySchema, RECORDED_AT_MAX_AHEAD_MS } from "@mimimilli/shared";
import { worksPost } from "./helpers/libraryApi.ts";
import { defineContract, type ContractHarness } from "./helpers/contractHarness.ts";
import { nextRecordedAt } from "./helpers/recordedAt.ts";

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
  assert.equal(
    (await harness.send("POST", `/api/works/${id}/resume`, { ...resume, at: nextRecordedAt() }))
      .status,
    200,
  );
  assert.equal(
    (await harness.send("POST", `/api/works/${id}/last-played`, { at: nextRecordedAt() })).status,
    200,
  );
  return resume;
}

function complete(harness: ContractHarness, key: string, at = nextRecordedAt()) {
  return harness.send("POST", `/api/works/${harness.workId(key)}/completion`, { at });
}

contract("last-played の応答は、保存した最終再生日時そのもの", async (harness) => {
  const id = harness.workId("played");

  const touched = await harness.send("POST", `/api/works/${id}/last-played`, {
    at: nextRecordedAt(),
  });

  assert.equal(touched.status, 200);
  assert.equal(typeof touched.body.lastPlayedAt, "string");
  assert.equal((await detail(harness, "played")).lastPlayedAt, touched.body.lastPlayedAt);
  const missing = await harness.send("POST", `/api/works/${crypto.randomUUID()}/last-played`, {
    at: nextRecordedAt(),
  });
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

  const done = await complete(harness, "played");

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
    (
      await harness.send("POST", `/api/works/${crypto.randomUUID()}/completion`, {
        at: nextRecordedAt(),
      })
    ).status,
    404,
  );
});

contract("聴了の日時は再生履歴の消去で消え、書き戻しで元に戻る", async (harness) => {
  const id = harness.workId("played");
  const path = `/api/works/${id}/play-history`;
  await play(harness, "played");
  const done = await complete(harness, "played");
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

const BASE = Math.floor((Date.now() - 60_000) / 1000) * 1000;
const secondsAfterBase = (seconds: number) => new Date(BASE + seconds * 1000).toISOString();
const T1 = secondsAfterBase(1);
const T2 = secondsAfterBase(2);
const T3 = secondsAfterBase(3);

type RecordWrite =
  | { kind: "resume"; offsetSec: number; at: string }
  | { kind: "completion"; at: string }
  | { kind: "last-played"; at: string };

/** 履歴を消してから writes を順に送り、残った記録を返す */
async function arriveInOrder(harness: ContractHarness, writes: readonly RecordWrite[]) {
  const id = harness.workId("played");
  await harness.send("DELETE", `/api/works/${id}/play-history`);
  const variant = (await detail(harness, "played")).variants[0];
  for (const write of writes) {
    const body =
      write.kind === "resume"
        ? {
            variantId: variant.id,
            trackId: variant.tracks[0].id,
            offsetSec: write.offsetSec,
            at: write.at,
          }
        : { at: write.at };
    const res = await harness.send("POST", `/api/works/${id}/${write.kind}`, body);
    assert.equal(res.status, 200, write.kind);
  }
  const { resume, lastCompletedAt, lastPlayedAt } = await detail(harness, "played");
  return { offsetSec: resume?.offsetSec ?? null, lastCompletedAt, lastPlayedAt };
}

async function assertSameForEveryOrder(
  harness: ContractHarness,
  orders: readonly (readonly RecordWrite[])[],
  expected: Awaited<ReturnType<typeof arriveInOrder>>,
) {
  for (const writes of orders) {
    assert.deepEqual(
      await arriveInOrder(harness, writes),
      expected,
      writes.map((w) => `${w.kind}@${w.at}`).join(" → "),
    );
  }
}

contract("聴了の前の続きからは、聴了と逆の順で届いても消えたまま", async (harness) => {
  const resume: RecordWrite = { kind: "resume", offsetSec: 1, at: T1 };
  const completion: RecordWrite = { kind: "completion", at: T2 };
  await assertSameForEveryOrder(
    harness,
    [
      [resume, completion],
      [completion, resume],
    ],
    { offsetSec: null, lastCompletedAt: T2, lastPlayedAt: null },
  );
});

contract("聴了のあとの続きからは、聴了より先に届いても残る", async (harness) => {
  const completion: RecordWrite = { kind: "completion", at: T2 };
  const resume: RecordWrite = { kind: "resume", offsetSec: 0.2, at: T3 };
  await assertSameForEveryOrder(
    harness,
    [
      [completion, resume],
      [resume, completion],
    ],
    { offsetSec: 0.2, lastCompletedAt: T2, lastPlayedAt: null },
  );
});

contract("同じ時刻の続きからと聴了は、聴了が勝つ", async (harness) => {
  const resume: RecordWrite = { kind: "resume", offsetSec: 1, at: T2 };
  const completion: RecordWrite = { kind: "completion", at: T2 };
  await assertSameForEveryOrder(
    harness,
    [
      [resume, completion],
      [completion, resume],
    ],
    { offsetSec: null, lastCompletedAt: T2, lastPlayedAt: null },
  );
});

contract(
  "同じ書き込みが二重に届いても、古い書き込みが遅れて届いても結果は同じ",
  async (harness) => {
    const r1: RecordWrite = { kind: "resume", offsetSec: 1, at: T1 };
    const c2: RecordWrite = { kind: "completion", at: T2 };
    const r3: RecordWrite = { kind: "resume", offsetSec: 0.3, at: T3 };
    const l1: RecordWrite = { kind: "last-played", at: T1 };
    const l3: RecordWrite = { kind: "last-played", at: T3 };
    await assertSameForEveryOrder(
      harness,
      [
        [l1, r1, c2, l3, r3],
        [r3, l3, c2, r1, l1],
        [l1, r1, r1, c2, c2, l3, l3, r3, r3],
        [r3, c2, r1, l3, r3, l1, c2, r1, l3],
      ],
      { offsetSec: 0.3, lastCompletedAt: T2, lastPlayedAt: T3 },
    );
  },
);

contract("聴了と最後に再生の応答は、届いた中で最も新しい日時を返す", async (harness) => {
  const id = harness.workId("played");
  assert.equal((await complete(harness, "played", T3)).body.lastCompletedAt, T3);
  assert.equal((await complete(harness, "played", T1)).body.lastCompletedAt, T3);
  assert.equal(
    (await complete(harness, "played", T3.replace(".000Z", "Z"))).body.lastCompletedAt,
    T3,
  );
  const lastPlayed = (at: string) => harness.send("POST", `/api/works/${id}/last-played`, { at });
  assert.equal((await lastPlayed(T2)).body.lastPlayedAt, T2);
  assert.equal((await lastPlayed(T1)).body.lastPlayedAt, T2);
  for (const path of ["completion", "last-played"]) {
    assert.equal((await harness.send("POST", `/api/works/${id}/${path}`)).status, 400);
    assert.equal(
      (await harness.send("POST", `/api/works/${id}/${path}`, { at: "foo" })).status,
      400,
    );
  }
});

contract("続きからと聴了の応答は、畳んだあとに残った続きからを返す", async (harness) => {
  const id = harness.workId("played");
  await harness.send("DELETE", `/api/works/${id}/play-history`);
  const variant = (await detail(harness, "played")).variants[0];
  const resumeAt = (offsetSec: number, at: string) =>
    harness.send("POST", `/api/works/${id}/resume`, {
      variantId: variant.id,
      trackId: variant.tracks[0].id,
      offsetSec,
      at,
    });
  const resumeOf = (offsetSec: number) => ({
    variantId: variant.id,
    trackId: variant.tracks[0].id,
    offsetSec,
  });

  assert.deepEqual((await resumeAt(0.3, T3)).body, { resume: resumeOf(0.3), resumeRecordedAt: T3 });
  assert.deepEqual((await resumeAt(0.1, T1)).body, { resume: resumeOf(0.3), resumeRecordedAt: T3 });
  assert.deepEqual((await complete(harness, "played", T2)).body, {
    lastCompletedAt: T2,
    resume: resumeOf(0.3),
    resumeRecordedAt: T3,
  });
  assert.deepEqual((await complete(harness, "played", T3)).body, {
    lastCompletedAt: T3,
    resume: null,
    resumeRecordedAt: T3,
  });
  assert.equal((await resumeAt(0.1, "foo")).status, 400);
});

contract("今より5分を超えて先の時刻の記録は 400 で、5分以内は受け付ける", async (harness) => {
  const id = harness.workId("played");
  const variant = (await detail(harness, "played")).variants[0];
  const send = (path: string, at: string) =>
    harness.send(
      "POST",
      `/api/works/${id}/${path}`,
      path === "resume"
        ? { variantId: variant.id, trackId: variant.tracks[0].id, offsetSec: 0.1, at }
        : { at },
    );
  const tooFar = new Date(Date.now() + RECORDED_AT_MAX_AHEAD_MS + 60_000).toISOString();
  const near = new Date(Date.now() + 60_000).toISOString();
  for (const path of ["resume", "completion", "last-played"]) {
    const rejected = await send(path, tooFar);
    assert.equal(rejected.status, 400, path);
    assert.equal(rejected.body.error.code, "invalid_request", path);
    assert.equal((await send(path, near)).status, 200, path);
  }
});

contract("書き戻した日時も同じ形で保存し、そのあとの記録と時刻で比べられる", async (harness) => {
  const id = harness.workId("played");
  const path = `/api/works/${id}/play-history`;
  const short = T1.replace(".000Z", "Z");
  const put = await harness.send("PUT", path, {
    resume: null,
    lastPlayedAt: short,
    lastCompletedAt: short,
  });
  assert.equal(put.status, 204);
  const restored = await detail(harness, "played");
  assert.equal(restored.lastPlayedAt, T1);
  assert.equal(restored.lastCompletedAt, T1);

  const later = new Date(BASE + 1500).toISOString();
  const lastPlayed = await harness.send("POST", `/api/works/${id}/last-played`, { at: later });
  assert.equal(lastPlayed.body.lastPlayedAt, later);
  assert.equal((await complete(harness, "played", later)).body.lastCompletedAt, later);
});
