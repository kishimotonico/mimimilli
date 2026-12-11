// ドメインエラーの HTTP 応答（ステータスと code）が fixture と real で同じであることを縛る。
import assert from "node:assert/strict";
import { defineContract } from "./helpers/contractHarness.ts";
import { nextRecordedAt } from "./helpers/recordedAt.ts";

const contract = defineContract({ works: [{ key: "target" }] });

contract("古い sourceRevision での更新は 409 source_changed", async (harness) => {
  const id = harness.workId("target");

  const res = await harness.send("PATCH", `/api/works/${id}`, {
    sourceRevision: "0".repeat(64),
    title: "改題",
  });

  assert.equal(res.status, 409);
  assert.equal(res.body.error.code, "source_changed");
});

contract("登録済みのパスを登録すると 409 conflict", async (harness) => {
  const res = await harness.send("POST", "/api/works", {
    path: "target",
    title: "二重登録",
    rjCode: "",
    applyCover: false,
    applyUrl: false,
  });

  assert.equal(res.status, 409);
  assert.equal(res.body.error.code, "conflict");
});

contract("存在しない作品は 404 not_found", async (harness) => {
  const res = await harness.json(`/api/works/${crypto.randomUUID()}`);

  assert.equal(res.status, 404);
  assert.equal(res.body.error.code, "not_found");
});

contract(
  "存在しないパスの登録は 404 not_found",
  async (harness) => {
    const res = await harness.send("POST", "/api/works", {
      path: "no-such-folder",
      title: "登録できない",
      rjCode: "",
      applyCover: false,
      applyUrl: false,
    });

    assert.equal(res.status, 404);
    assert.equal(res.body.error.code, "not_found");
  },
  // fixture のファイルシステムは作品から作る合成のツリーで、実在を検証する正本ではない
  { kinds: ["real"] },
);

contract("作品に属さない再開位置は 400 invalid_request", async (harness) => {
  const id = harness.workId("target");

  const res = await harness.send("POST", `/api/works/${id}/resume`, {
    variantId: crypto.randomUUID(),
    trackId: crypto.randomUUID(),
    offsetSec: 1,
    at: nextRecordedAt(),
  });

  assert.equal(res.status, 400);
  assert.equal(res.body.error.code, "invalid_request");
});

contract("同時に始めたスキャンの片方は 409 conflict で、実行中のジョブを返す", async (harness) => {
  const [a, b] = await Promise.all([
    harness.send("POST", "/api/scan", {}),
    harness.send("POST", "/api/scan", {}),
  ]);

  const [started, rejected] = a.status === 202 ? [a, b] : [b, a];
  assert.equal(started.status, 202);
  assert.equal(rejected.status, 409);
  assert.equal(rejected.body.error.code, "conflict");
  assert.equal(rejected.body.active.id, started.body.job.id);
});
