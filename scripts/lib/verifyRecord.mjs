// フルの test・smoke の「通過済みの記録」。
// キー: kind の結果に効くパスだけの HEAD の内容・コマンド・実行環境（効くパスは testScope.mjs が正）。
// 記録は成功だけで、git の common dir 配下に置いて全 worktree で共有する。
// 重い検証は全 worktree で1本ずつ（検証のロック）。順序: 検証のロック → 記録 → 流す（smoke は中で smoke のロック）。
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { acquirePortLock } from "./portLock.mjs";

// smoke のロック（23417、client/tests/smoke/smokeLock.ts）とは別の番号。OS の一時ポート範囲の外。
export const VERIFY_LOCK_PORT = 23418;

export function computeKey({ tree, command, environment }) {
  const sorted = Object.fromEntries(
    Object.entries(environment).sort(([a], [b]) => a.localeCompare(b)),
  );
  const canonical = JSON.stringify({ tree, command, environment: sorted });
  return createHash("sha256").update(canonical).digest("hex").slice(0, 32);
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
    async remove(key) {
      await rm(fileOf(key), { force: true });
    },
  };
}

/**
 * 記録を使って run を流す。戻り値は終了コード。
 * getState() は { clean, key, reason }。clean でない（効くパスに変更がある、node_modules が lockfile と食い違う）
 * ときは reason を出して、記録を見ず・残さない。run() は { code, interrupted } を返す。
 * force は記録を見ずに流し、テストの失敗（シグナルによる中断ではない）で終わったらそのキーの記録を消す。
 */
export async function runWithRecord({ describe, force, store, acquireLock, getState, run, log }) {
  const passed = async (state) => {
    if (force || !state.clean) return false;
    const record = await store.read(state.key);
    if (!record) return false;
    log(`通過済み: ${describe}（${record.finishedAt}、${record.durationSec}秒）。流しません。`);
    return true;
  };

  if (await passed(await getState())) return 0;

  const release = await acquireLock();
  try {
    const state = await getState();
    if (await passed(state)) return 0;
    if (!state.clean) log(state.reason);

    const startedAt = Date.now();
    const { code, interrupted } = await run();
    if (!state.clean) return code;
    if (code !== 0) {
      if (force && !interrupted) await tryStore(() => store.remove(state.key), log);
      return code;
    }
    const after = await getState();
    if (after.clean && after.key === state.key) {
      await tryStore(
        () =>
          store.write(state.key, {
            key: state.key,
            describe,
            finishedAt: new Date().toISOString(),
            durationSec: Math.round((Date.now() - startedAt) / 1000),
          }),
        log,
      );
    } else {
      log("実行中にツリーが変わったので、通過済みの記録は残しません。");
    }
    return 0;
  } finally {
    await release();
  }
}

async function tryStore(action, log) {
  try {
    await action();
  } catch (error) {
    log(
      `通過済みの記録を更新できませんでした（${error.code ?? error.message}）。結果は変わりません。`,
    );
  }
}

export function acquireVerifyLock({ port = VERIFY_LOCK_PORT, log = console.log, signal } = {}) {
  return acquirePortLock({
    port,
    signal,
    onWait: (waitPort) =>
      log(
        `別の検証（test または smoke の全件）が実行中です（ポート ${waitPort}）。終了を待っています。長く続くなら持ち主を確認してください（Linux: ss -ltnp、Windows: netstat -ano）`,
      ),
  });
}
