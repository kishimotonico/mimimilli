// POST /root-reconfiguration の検証契約。fixture/real 両アダプタで同じ形式チェックを通ることを確認する。
import assert from "node:assert/strict";
import { realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { createFixtureAdapter } from "../src/adapters/fixture/index.ts";
import { createTestRealAdapter } from "./helpers/realAdapter.ts";
import { createApp } from "./helpers/testApp.ts";
import { makeTestScope, makeTestDirectory } from "./helpers/testDirectory.ts";

async function startReconfiguration(app: ReturnType<typeof createApp>, rootFolder: string) {
  return app.request("/api/root-reconfiguration", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ rootFolder }),
  });
}

test("fixtureアダプタ: 相対パスは400 invalid_requestになる", async () => {
  const app = createApp(createFixtureAdapter(), { timeZone: "UTC" });
  const res = await startReconfiguration(app, "not/an/absolute/path");
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.error.code, "invalid_request");
});

test("fixtureアダプタ: 空文字は400 invalid_requestになる", async () => {
  const app = createApp(createFixtureAdapter(), { timeZone: "UTC" });
  const res = await startReconfiguration(app, "   ");
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.error.code, "invalid_request");
});

test("fixtureアダプタ: 絶対パスは保存できる", async () => {
  const app = createApp(createFixtureAdapter({ rootRebuildStepMs: 1 }), { timeZone: "UTC" });
  const res = await startReconfiguration(app, "/library/new-root");
  assert.equal(res.status, 202);
  assert.equal((await res.json()).rootFolder, "/library/new-root");
  await app.shutdown();
});

test("realアダプタ: 相対パスは fixture と同じく400 invalid_requestになる", async (t) => {
  const scope = makeTestScope();
  t.after(scope.cleanup);
  const adapter = scope.own(createTestRealAdapter({ database: { kind: "memory" } }));
  const app = createApp(adapter, { timeZone: "UTC" });
  const res = await startReconfiguration(app, "not/an/absolute/path");
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.error.code, "invalid_request");
});

test("realアダプタ: 存在しない絶対パスは400 invalid_requestになる", async (t) => {
  const scope = makeTestScope();
  t.after(scope.cleanup);
  const adapter = scope.own(createTestRealAdapter({ database: { kind: "memory" } }));
  const app = createApp(adapter, { timeZone: "UTC" });
  const res = await startReconfiguration(app, "/path/does/not/exist/for-mimimilli");
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.error.code, "invalid_request");
});

test("realアダプタ: 存在するがディレクトリでないパスは400 invalid_requestになる", async (t) => {
  const dir = makeTestDirectory("settings-route").path;
  const scope = makeTestScope();
  t.after(scope.cleanup);
  const adapter = scope.own(createTestRealAdapter({ database: { kind: "memory" } }));
  const app = createApp(adapter, { timeZone: "UTC" });
  const filePath = join(dir, "not-a-directory.txt");
  writeFileSync(filePath, "x");
  const res = await startReconfiguration(app, filePath);
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.error.code, "invalid_request");
});

test("realアダプタ: 存在するディレクトリは保存できる", async (t) => {
  const dir = makeTestDirectory("settings-route").path;
  const scope = makeTestScope();
  t.after(scope.cleanup);
  const adapter = scope.own(createTestRealAdapter({ database: { kind: "memory" } }));
  const app = createApp(adapter, { timeZone: "UTC" });
  const res = await startReconfiguration(app, dir);
  assert.equal(res.status, 202);
  assert.equal((await res.json()).rootFolder, realpathSync(dir));
  await app.shutdown();
});
