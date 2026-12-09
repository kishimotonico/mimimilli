// フルの test と smoke を、通過済みの記録つきで流す。使い方は docs/HANDOFF.md の「起動・検証コマンド」。
//   node scripts/verify.mjs <test|smoke> [--force] [-- 追加の引数]
// smoke に追加の引数（特定の spec・--ui など）があるときは部分実行なので、記録を見ず・残さない。
import path from "node:path";
import { changedFiles, commonDir, dirtyPaths, repoRoot, treeHash } from "./lib/gitState.mjs";
import { runCommand } from "./lib/runCommand.mjs";
import { describeEnvironment } from "./lib/verifyEnvironment.mjs";
import {
  acquireKeyLock,
  computeKey,
  createRecordStore,
  runWithRecord,
} from "./lib/verifyRecord.mjs";

const RAW_SCRIPT = { test: "test:run", smoke: "test:smoke:run" };

async function main() {
  const [kind, ...rest] = process.argv.slice(2);
  if (!(kind in RAW_SCRIPT)) {
    console.error("使い方: node scripts/verify.mjs <test|smoke> [--force] [追加の引数]");
    return 2;
  }
  const force = rest.includes("--force");
  const extra = rest.filter((arg) => arg !== "--force");
  const raw = () => runCommand("pnpm", ["run", RAW_SCRIPT[kind], ...extra]);

  if (kind === "test" && extra.length > 0) {
    console.error(
      "pnpm test は引数を取りません。範囲を絞るなら pnpm test:related、pnpm test:client / pnpm test:server を使ってください。",
    );
    return 2;
  }
  if (extra.length > 0) return raw();

  const root = repoRoot();
  const dirty = dirtyPaths(root);
  if (dirty.length > 0) {
    console.log(
      `未コミット・未追跡の変更が ${dirty.length} 件あるので、通過済みの記録は使わず、残しません。`,
    );
    return raw();
  }

  const tree = treeHash(root);
  const key = computeKey({ tree, command: kind, environment: describeEnvironment(root, kind) });
  const store = createRecordStore(path.join(commonDir(root), "mimimilli-verify"));
  return runWithRecord({
    key,
    describe: `${kind}（tree ${tree.slice(0, 10)}）`,
    force,
    store,
    acquireLock: (lockKey) => acquireKeyLock(lockKey),
    run: raw,
    isStillClean: async () => dirtyPaths(root).length === 0 && treeHash(root) === tree,
    log: (message) => console.log(message),
  });
}

process.exitCode = await main();
