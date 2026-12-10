// pnpm test / pnpm test:smoke の本体。フルの検証を、全 worktree で1本ずつ・通過済みの記録つきで流す。
// 使い方は docs/HANDOFF.md の「起動・検証コマンド」。
//   pnpm test [--force]
//   pnpm test:smoke [--force] [playwright の引数]
// smoke に追加の引数（特定の spec・--ui など）があるときは部分実行なので、ロックも記録も使わない。
import path from "node:path";
import {
  commonDir,
  effectiveDirtyPaths,
  effectiveTreeHash,
  installMismatch,
  repoRoot,
} from "./lib/gitState.mjs";
import { runCommand } from "./lib/runCommand.mjs";
import { holdsSession } from "./lib/smokeSession.mjs";
import { describeEnvironment } from "./lib/verifyEnvironment.mjs";
import {
  acquireVerifyLock,
  computeKey,
  createRecordStore,
  runWithRecord,
} from "./lib/verifyRecord.mjs";

const RAW_SCRIPT = { test: "test:run", smoke: "test:smoke:run" };
const COMMAND_NAME = { test: "pnpm test", smoke: "pnpm test:smoke" };

async function main() {
  const [kind, ...rest] = process.argv.slice(2);
  if (!(kind in RAW_SCRIPT)) {
    console.error("使い方: pnpm test [--force] / pnpm test:smoke [--force] [playwright の引数]");
    return 2;
  }
  const force = rest.includes("--force");
  const extra = rest.filter((arg) => arg !== "--force");
  const raw = () => runCommand("pnpm", ["run", RAW_SCRIPT[kind], ...extra]);
  const rawCode = async () => (await raw()).code;

  if (kind === "test" && extra.length > 0) {
    console.error(
      "pnpm test は --force 以外の引数を取りません。範囲を絞るなら pnpm test:related、pnpm test:client、pnpm test:server を使ってください。",
    );
    return 2;
  }
  if (extra.length > 0 || (kind === "smoke" && holdsSession([], process.env))) return rawCode();

  const root = repoRoot();
  const environment = describeEnvironment(root, kind);
  const getState = async () => {
    const dirty = effectiveDirtyPaths(root, kind);
    const mismatch = installMismatch(root);
    return {
      clean: dirty.length === 0 && mismatch === null,
      reason:
        mismatch ??
        `効くパスに未コミット・未追跡の変更が ${dirty.length} 件あるので、通過済みの記録は使わず、残しません。`,
      key: computeKey({
        tree: effectiveTreeHash(root, kind),
        command: kind,
        environment,
      }),
    };
  };

  return runWithRecord({
    describe: COMMAND_NAME[kind],
    force,
    store: createRecordStore(path.join(commonDir(root), "mimimilli-verify")),
    acquireLock: () => acquireVerifyLock(),
    getState,
    run: raw,
    log: (message) => console.log(message),
  });
}

process.exitCode = await main();
