// フルの test・smoke の「通過済みの記録」。キーは ツリーのハッシュ・コマンド・実行環境。
// 記録は成功だけで、git の common dir 配下に置いて全 worktree で共有する。
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { acquirePortLock } from "./portLock.mjs";

// smoke のロック（23417）と OS の一時ポート範囲を避けた、キーごとのロック用の範囲。
// 異なるキーが同じポートに当たると互いに待つだけで、記録の正しさには影響しない。
export const KEY_LOCK_PORT_BASE = 23500;
export const KEY_LOCK_PORT_COUNT = 400;

export function computeKey({ tree, command, environment }) {
  const canonical = JSON.stringify({ tree, command, environment: sortKeys(environment) });
  return createHash("sha256").update(canonical).digest("hex").slice(0, 32);
}

function sortKeys(value) {
  return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)));
}

export function lockPortForKey(key) {
  return KEY_LOCK_PORT_BASE + (Number.parseInt(key.slice(0, 8), 16) % KEY_LOCK_PORT_COUNT);
}

export function createRecordStore(rootDir) {
  const fileOf = (key) => path.join(rootDir, `${key}.json`);
  return {
    async read(key) {
      try {
        return JSON.parse(await readFile(fileOf(key), "utf8"));
      } catch (error) {
        if (error.code === "ENOENT") return null;
        throw error;
      }
    },
    async write(key, record) {
      await mkdir(rootDir, { recursive: true });
      const tmp = `${fileOf(key)}.${process.pid}.tmp`;
      await writeFile(tmp, `${JSON.stringify(record, null, 2)}\n`);
      await rename(tmp, fileOf(key));
    },
  };
}

/**
 * 記録を使って run を流す。戻り値は終了コード。
 * 順序: キーのロックを取る → 記録を見る → run（smoke はこの中で globalSetup が smoke のロックを待つ）。
 * force のときは記録を見ず、ロックも取らない（成功すれば記録する）。
 */
export async function runWithRecord({
  key,
  describe,
  force,
  store,
  acquireLock,
  run,
  isStillClean,
  log,
}) {
  const passed = async () => {
    const record = await store.read(key);
    if (!record) return false;
    log(`通過済み: ${describe}（${record.finishedAt}、${record.durationSec}秒）。流しません。`);
    return true;
  };

  let release = async () => {};
  if (!force) {
    if (await passed()) return 0;
    release = await acquireLock(key);
  }
  try {
    if (!force && (await passed())) return 0;
    const startedAt = Date.now();
    const code = await run();
    if (code !== 0) return code;
    if (await isStillClean()) {
      await store.write(key, {
        key,
        describe,
        finishedAt: new Date().toISOString(),
        durationSec: Math.round((Date.now() - startedAt) / 1000),
      });
    } else {
      log("実行中にツリーが変わったので、通過済みの記録は残しません。");
    }
    return 0;
  } finally {
    await release();
  }
}

export function acquireKeyLock(key, { log = console.log, signal } = {}) {
  return acquirePortLock({
    port: lockPortForKey(key),
    signal,
    onWait: () => log("同じ検証が別のプロセスで実行中です。終わるのを待って、記録を見直します。"),
  });
}
