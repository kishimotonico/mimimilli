import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { createServer } from "node:net";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { acquirePortLock } from "./lib/portLock.mjs";
import {
  acquireVerifyLock,
  computeKey,
  createRecordStore,
  runWithRecord,
} from "./lib/verifyRecord.mjs";

const base = { tree: "t1", command: "test", environment: { node: "v24", TZ: "" } };

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

test("キーは環境の順序に依らず、tree・コマンド・環境のどれが変わっても変わる", () => {
  const key = computeKey(base);
  assert.equal(key, computeKey({ ...base, environment: { TZ: "", node: "v24" } }));
  assert.notEqual(key, computeKey({ ...base, tree: "t2" }));
  assert.notEqual(key, computeKey({ ...base, command: "smoke" }));
  assert.notEqual(key, computeKey({ ...base, environment: { node: "v24", TZ: "UTC" } }));
});

async function makeStore() {
  return createRecordStore(await mkdtemp(path.join(os.tmpdir(), "verify-record-")));
}

function harness(store, overrides = {}) {
  const calls = { run: 0, logs: [], lock: 0 };
  return {
    calls,
    options: {
      describe: "test",
      force: false,
      store,
      acquireLock: async () => {
        calls.lock += 1;
        return async () => {};
      },
      getState: async () => ({ clean: true, key: "k1" }),
      run: async () => {
        calls.run += 1;
        return { code: 0, interrupted: false };
      },
      log: (message) => calls.logs.push(message),
      ...overrides,
    },
  };
}

test("成功を記録し、次はロックも取らず流さずに通過済みと出す", async () => {
  const store = await makeStore();
  await runWithRecord(harness(store).options);
  const second = harness(store);
  assert.equal(await runWithRecord(second.options), 0);
  assert.equal(second.calls.run, 0);
  assert.equal(second.calls.lock, 0);
  assert.match(second.calls.logs[0], /通過済み/);
});

test("失敗は記録せず、終了コードを返す", async () => {
  const store = await makeStore();
  const failing = harness(store, { run: async () => ({ code: 1, interrupted: false }) });
  assert.equal(await runWithRecord(failing.options), 1);
  assert.equal(await store.read("k1"), null);
});

test("force は記録を見ずに流し、失敗したらそのキーの記録を消す", async () => {
  const store = await makeStore();
  await runWithRecord(harness(store).options);
  const forced = harness(store, { force: true });
  await runWithRecord(forced.options);
  assert.equal(forced.calls.run, 1);
  const failing = { force: true, run: async () => ({ code: 1, interrupted: false }) };
  await runWithRecord(harness(store, failing).options);
  assert.equal(await store.read("k1"), null);
});

test("force がシグナルで中断されたときは、記録を消さない", async () => {
  const store = await makeStore();
  await runWithRecord(harness(store).options);
  const interrupted = { force: true, run: async () => ({ code: 1, interrupted: true }) };
  assert.equal(await runWithRecord(harness(store, interrupted).options), 1);
  assert.notEqual(await store.read("k1"), null);
});

test("効くパスが dirty なら記録を使わず、残さない", async () => {
  const store = await makeStore();
  await store.write("k1", { finishedAt: "x", durationSec: 1 });
  const dirty = harness(store, { getState: async () => ({ clean: false, key: "k1" }) });
  assert.equal(await runWithRecord(dirty.options), 0);
  assert.equal(dirty.calls.run, 1);
  await store.remove("k1");
  await runWithRecord(dirty.options);
  assert.equal(await store.read("k1"), null);
});

test("ロックを待つあいだに dirty になったら、記録を使わずに流す", async () => {
  const store = await makeStore();
  await store.write("k1", { finishedAt: "x", durationSec: 1 });
  const states = [
    { clean: true, key: "k0" },
    { clean: false, key: "k1" },
    { clean: false, key: "k1" },
  ];
  const h = harness(store, { getState: async () => states.shift() ?? { clean: false, key: "k1" } });
  await runWithRecord(h.options);
  assert.equal(h.calls.run, 1);
});

test("実行中にキーが変わったら記録しない", async () => {
  const store = await makeStore();
  const states = [
    { clean: true, key: "k1" },
    { clean: true, key: "k1" },
    { clean: true, key: "k2" },
  ];
  await runWithRecord(harness(store, { getState: async () => states.shift() }).options);
  assert.equal(await store.read("k1"), null);
  assert.equal(await store.read("k2"), null);
});

test("記録の書き込みに失敗しても終了コードは変わらず、警告を出す", async () => {
  const store = await makeStore();
  const failingStore = {
    ...store,
    write: async () => {
      throw Object.assign(new Error("denied"), { code: "EACCES" });
    },
  };
  const h = harness(failingStore);
  assert.equal(await runWithRecord(h.options), 0);
  assert.match(h.calls.logs.join("\n"), /EACCES/);
});

test("同じキーが同時に始まっても、ロックの後で記録を見直して1回しか流さない", async () => {
  const store = await makeStore();
  const port = await freePort();
  const acquireLock = () => acquirePortLock({ port, pollIntervalMs: 10 });
  const a = harness(store, { acquireLock });
  const b = harness(store, { acquireLock });
  const codes = await Promise.all([runWithRecord(a.options), runWithRecord(b.options)]);
  assert.deepEqual(codes, [0, 0]);
  assert.equal(a.calls.run + b.calls.run, 1);
});

test("検証のロックは待っているあいだ、ポートと調べ方を案内する", async () => {
  const port = await freePort();
  const release = await acquireVerifyLock({ port });
  const logs = [];
  const waiting = acquireVerifyLock({
    port,
    log: (m) => logs.push(m),
    signal: AbortSignal.timeout(80),
  });
  await assert.rejects(waiting);
  assert.match(logs[0], new RegExp(`ポート ${port}`));
  assert.match(logs[0], /ss -ltnp/);
  await release();
});
