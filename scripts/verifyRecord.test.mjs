import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { acquirePortLock } from "./lib/portLock.mjs";
import {
  computeKey,
  createRecordStore,
  KEY_LOCK_PORT_BASE,
  KEY_LOCK_PORT_COUNT,
  lockPortForKey,
  runWithRecord,
} from "./lib/verifyRecord.mjs";

const base = { tree: "t1", command: "test", environment: { node: "v24", bun: "1.3" } };

test("キーは順序に依らず、tree・コマンド・環境のどれが変わっても変わる", () => {
  const key = computeKey(base);
  assert.equal(key, computeKey({ ...base, environment: { bun: "1.3", node: "v24" } }));
  assert.notEqual(key, computeKey({ ...base, tree: "t2" }));
  assert.notEqual(key, computeKey({ ...base, command: "smoke" }));
  assert.notEqual(key, computeKey({ ...base, environment: { node: "v24", bun: "1.4" } }));
});

test("キーごとのロックのポートは決まった範囲に入る", () => {
  const port = lockPortForKey(computeKey(base));
  assert.ok(port >= KEY_LOCK_PORT_BASE && port < KEY_LOCK_PORT_BASE + KEY_LOCK_PORT_COUNT);
});

async function makeStore() {
  return createRecordStore(await mkdtemp(path.join(os.tmpdir(), "verify-record-")));
}

function harness(store, overrides = {}) {
  const calls = { run: 0, logs: [] };
  return {
    calls,
    options: {
      key: "k1",
      describe: "test",
      force: false,
      store,
      acquireLock: async () => async () => {},
      run: async () => {
        calls.run += 1;
        return 0;
      },
      isStillClean: async () => true,
      log: (message) => calls.logs.push(message),
      ...overrides,
    },
  };
}

test("成功を記録し、次は流さずに通過済みと出す", async () => {
  const store = await makeStore();
  const first = harness(store);
  assert.equal(await runWithRecord(first.options), 0);
  assert.equal(first.calls.run, 1);
  const second = harness(store);
  assert.equal(await runWithRecord(second.options), 0);
  assert.equal(second.calls.run, 0);
  assert.match(second.calls.logs[0], /通過済み/);
});

test("失敗は記録せず、終了コードを返す", async () => {
  const store = await makeStore();
  const failing = harness(store, { run: async () => 1 });
  assert.equal(await runWithRecord(failing.options), 1);
  assert.equal(await store.read("k1"), null);
});

test("force は記録を見ずに流す", async () => {
  const store = await makeStore();
  await runWithRecord(harness(store).options);
  const forced = harness(store, { force: true });
  await runWithRecord(forced.options);
  assert.equal(forced.calls.run, 1);
});

test("実行中にツリーが変わったら記録しない", async () => {
  const store = await makeStore();
  await runWithRecord(harness(store, { isStillClean: async () => false }).options);
  assert.equal(await store.read("k1"), null);
});

test("同じキーが同時に始まっても、ロックの後で記録を見直して1回しか流さない", async () => {
  const store = await makeStore();
  const port = 23899;
  const acquireLock = () => acquirePortLock({ port, pollIntervalMs: 10 });
  const a = harness(store, { acquireLock });
  const b = harness(store, { acquireLock });
  const codes = await Promise.all([runWithRecord(a.options), runWithRecord(b.options)]);
  assert.deepEqual(codes, [0, 0]);
  assert.equal(a.calls.run + b.calls.run, 1);
});

test("ロックの所有者が解放するまで、ほかは待つ", async () => {
  const port = 23898;
  const release = await acquirePortLock({ port });
  let acquired = false;
  const waiting = acquirePortLock({ port, pollIntervalMs: 10 }).then((r) => {
    acquired = true;
    return r;
  });
  await new Promise((resolve) => setTimeout(resolve, 60));
  assert.equal(acquired, false);
  await release();
  await (
    await waiting
  )();
  assert.equal(acquired, true);
});
