import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { installMismatch } from "./lib/gitState.mjs";
import { runCommand } from "./lib/runCommand.mjs";
import { holdsSession } from "./lib/smokeSession.mjs";

async function makeRoot(installed, lock) {
  const root = await mkdtemp(path.join(os.tmpdir(), "verify-install-"));
  await writeFile(path.join(root, "pnpm-lock.yaml"), lock);
  if (installed !== null) {
    await mkdir(path.join(root, "node_modules/.pnpm"), { recursive: true });
    await writeFile(path.join(root, "node_modules/.pnpm/lock.yaml"), installed);
  }
  return root;
}

test("node_modules の lockfile が揃っていれば（改行の違いは無視して）不一致ではない", async () => {
  assert.equal(installMismatch(await makeRoot("a: 1\r\nb: 2\r\n", "a: 1\nb: 2\n")), null);
});

test("install されていない、または lockfile と食い違うときは理由を返す", async () => {
  assert.match(installMismatch(await makeRoot(null, "a: 1\n")), /済んでいない/);
  assert.match(installMismatch(await makeRoot("a: 2\n", "a: 1\n")), /食い違っている/);
});

test("--ui と watch は検証のロックも記録も使わない側に判定される", () => {
  assert.equal(holdsSession(["--ui"], {}), true);
  assert.equal(holdsSession(["--ui-port=1"], {}), true);
  assert.equal(holdsSession([], { PWTEST_WATCH: "1" }), true);
  assert.equal(holdsSession(["spec.ts"], {}), false);
});

test("runCommand は終了コードを返し、シグナルで中断したときは interrupted にする", async () => {
  const failed = await runCommand(process.execPath, ["-e", "process.exit(3)"]);
  assert.deepEqual(failed, { code: 3, interrupted: false });

  const running = runCommand(process.execPath, ["-e", "setTimeout(() => {}, 10000)"]);
  setTimeout(() => process.emit("SIGTERM"), 200);
  const result = await running;
  assert.equal(result.interrupted, true);
  assert.notEqual(result.code, 0);
});
