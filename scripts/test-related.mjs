// 変えたファイル（base との差分と未コミット・未追跡の変更）に関係する client と server のテストだけを流す。
//   node scripts/test-related.mjs [--base <ref>] [--dry-run]
// base の既定は master との merge-base。範囲を絞れない変更（共有の設定など）のときは対象一式を流す。
import { readdirSync, readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { changedFiles, mergeBase, repoRoot } from "./lib/gitState.mjs";
import { classifyChanges, reachTests, resolveImports } from "./lib/relatedTests.mjs";
import { runCommand } from "./lib/runCommand.mjs";

function listTsFiles(root, dir) {
  const result = [];
  const walk = (current) => {
    for (const entry of readdirSync(path.join(root, current), { withFileTypes: true })) {
      if (entry.name === "node_modules") continue;
      const relative = `${current}/${entry.name}`;
      if (entry.isDirectory()) walk(relative);
      else if (entry.name.endsWith(".ts")) result.push(relative);
    }
  };
  if (existsSync(path.join(root, dir))) walk(dir);
  return result;
}

function selectServerTests(root, changed) {
  const files = ["server/src", "server/tests", "shared/src", "shared/testing"].flatMap((dir) =>
    listTsFiles(root, dir),
  );
  const known = new Set(files);
  const graph = new Map(
    files.map((file) => [
      file,
      resolveImports(file, readFileSync(path.join(root, file), "utf8"), (candidate) =>
        known.has(candidate),
      ),
    ]),
  );
  return reachTests({
    graph,
    changed: changed.filter((file) => known.has(file)),
    isTest: (file) => file.startsWith("server/tests/") && file.endsWith(".test.ts"),
  });
}

async function main() {
  const args = process.argv.slice(2);
  const baseIndex = args.indexOf("--base");
  const dryRun = args.includes("--dry-run");
  const root = repoRoot();
  const base = baseIndex >= 0 ? args[baseIndex + 1] : mergeBase(root);
  const changed = changedFiles(root, base);
  const plan = classifyChanges(changed);

  const steps = [];
  if (plan.client.mode === "all") {
    steps.push({
      label: "client 全件",
      command: "pnpm",
      args: ["--filter", "@mimimilli/client", "test"],
    });
  } else if (plan.client.mode === "related") {
    const files = plan.client.files.map((file) =>
      file.startsWith("client/") ? file.slice(7) : path.posix.join("..", file),
    );
    steps.push({
      label: `client related（変更 ${files.length} 件）`,
      command: "pnpm",
      args: [
        "--filter",
        "@mimimilli/client",
        "exec",
        "vitest",
        "related",
        "--run",
        "--passWithNoTests",
        ...files,
      ],
    });
  }
  if (plan.server.mode === "all") {
    steps.push({
      label: "server 全件",
      command: "pnpm",
      args: ["--filter", "@mimimilli/server", "test"],
    });
  } else if (plan.server.mode === "related") {
    const tests = selectServerTests(root, plan.server.files);
    if (tests.length > 0) {
      steps.push({
        label: `server ${tests.length} ファイル`,
        command: "pnpm",
        args: [
          "--filter",
          "@mimimilli/server",
          "exec",
          "bun",
          "test",
          "--parallel",
          ...tests.map((file) => `./${file.slice(7)}`),
        ],
      });
    }
  }

  console.log(`base: ${base.slice(0, 10)}、変更 ${changed.length} 件`);
  if (steps.length === 0) {
    console.log("関係するテストはありません。");
    return 0;
  }
  for (const step of steps) console.log(`- ${step.label}`);
  if (dryRun) return 0;
  for (const step of steps) {
    console.log(`\n== ${step.label} ==`);
    const code = await runCommand(step.command, step.args, { cwd: root });
    if (code !== 0) return code;
  }
  return 0;
}

process.exitCode = await main();
