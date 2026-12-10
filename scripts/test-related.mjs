// 変えたファイル（base との差分と未コミット・未追跡の変更）に関係する test だけを流す。
//   pnpm test:related [--base <ref>] [--dry-run]
// base の既定は master との merge-base。範囲の決め方は scripts/lib/testScope.mjs が正。
// smoke の spec・smoke の支えの変更はここでは流れない（pnpm test:smoke で確かめる）。
import { existsSync } from "node:fs";
import path from "node:path";
import { changedFiles, mergeBase, repoRoot } from "./lib/gitState.mjs";
import { classifyChanges, planSteps } from "./lib/testScope.mjs";
import { runCommand } from "./lib/runCommand.mjs";

function parseArgs(args) {
  const baseIndex = args.indexOf("--base");
  let base;
  if (baseIndex >= 0) {
    base = args[baseIndex + 1];
    if (!base || base.startsWith("--")) {
      throw new Error("--base には比べる元の ref（ブランチ名やコミット）を指定してください。");
    }
  }
  return { base, dryRun: args.includes("--dry-run") };
}

async function main() {
  const { base: baseArg, dryRun } = parseArgs(process.argv.slice(2));
  const root = repoRoot();
  const base = baseArg ?? mergeBase(root);
  const changed = changedFiles(root, base);
  const plan = classifyChanges(changed, { exists: (file) => existsSync(path.join(root, file)) });
  const steps = planSteps(plan);

  console.log(`base: ${base.slice(0, 10)}、変更 ${changed.length} 件`);
  if (steps.length === 0) {
    console.log("流すテストはありません。");
    return 0;
  }
  for (const step of steps) console.log(`- ${step.label}`);
  if (dryRun) return 0;
  for (const step of steps) {
    console.log(`\n== ${step.label} ==`);
    const { code } = await runCommand("pnpm", step.args, { cwd: root });
    if (code !== 0) return code;
  }
  return 0;
}

try {
  process.exitCode = await main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
