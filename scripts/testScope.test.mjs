import assert from "node:assert/strict";
import test from "node:test";

import { affectsKind, classifyChanges, isIgnoredPath } from "./lib/testScope.mjs";

const modes = (files, options) => {
  const plan = classifyChanges(files, options);
  return [plan.client.mode, plan.server.mode];
};

test("docs・backlog・md・scripts の mjs は、どの検証にも効かない", () => {
  for (const file of [
    "docs/a.md",
    "backlog/tasks/作品.md",
    "README.md",
    "scripts/x.mjs",
    ".gitignore",
  ]) {
    assert.ok(isIgnoredPath(file), file);
  }
  assert.deepEqual(modes(["docs/HANDOFF.md", "backlog/tasks/作品.md", "scripts/x.mjs"]), [
    "none",
    "none",
  ]);
});

test("server が読む scripts の ts は効く", () => {
  assert.equal(isIgnoredPath("scripts/lib/devRealEnv.ts"), false);
  assert.deepEqual(modes(["scripts/lib/devRealEnv.ts"]), ["none", "all"]);
});

test("client の ts・tsx は related、server は流さない", () => {
  assert.deepEqual(modes(["client/src/a.tsx"]), ["related", "none"]);
});

test("client の css・画像・設定・setup・消えたファイルは client 全件", () => {
  for (const file of [
    "client/src/styles/tailwind.css",
    "client/src/logo.png",
    "client/vitest.config.ts",
    "client/tests/unit/setup.ts",
  ]) {
    assert.deepEqual(modes([file]), ["all", "none"], file);
  }
  assert.deepEqual(modes(["client/src/gone.ts"], { exists: () => false }), ["all", "none"]);
});

test("server の変更は server 全件で、client は流さない", () => {
  assert.deepEqual(modes(["server/src/adapters/real/scanWorker.ts"]), ["none", "all"]);
  assert.deepEqual(modes(["server/drizzle/0001.sql"]), ["none", "all"]);
});

test("shared の ts は client related と server 全件、ts 以外は両方全件", () => {
  assert.deepEqual(modes(["shared/src/a.ts"]), ["related", "all"]);
  assert.deepEqual(modes(["shared/package.json"]), ["all", "all"]);
});

test("ルートの設定・lockfile は両方全件", () => {
  assert.deepEqual(modes(["package.json"]), ["all", "all"]);
  assert.deepEqual(modes(["pnpm-lock.yaml"]), ["all", "all"]);
});

test("smoke の spec は test には効かず、smoke には効く", () => {
  const file = "client/tests/smoke/a.smoke.spec.ts";
  assert.equal(affectsKind(file, "test"), false);
  assert.equal(affectsKind(file, "smoke"), true);
  assert.deepEqual(modes([file]), ["none", "none"]);
});

test("smoke の支えのファイルは test にも効き、client の related に渡る", () => {
  for (const file of [
    "client/tests/smoke/networkChange.ts",
    "client/tests/smoke/processSupport.ts",
  ]) {
    assert.equal(affectsKind(file, "test"), true, file);
    assert.deepEqual(modes([file]), ["related", "none"], file);
  }
  assert.equal(affectsKind("client/tests/smoke/harness/popover-menu.tsx", "test"), false);
  assert.equal(affectsKind("client/tests/smoke-support/smokeLock.test.ts", "test"), false);
  assert.equal(affectsKind("client/vite.smoke.config.ts", "test"), false);
  assert.equal(affectsKind("client/vite.smoke.config.ts", "smoke"), true);
});

test("scripts/lib は test と smoke の両方に効き、直下の起動スクリプトと *.test.mjs は効かない", () => {
  for (const kind of ["test", "smoke"]) {
    assert.equal(affectsKind("scripts/lib/portLock.mjs", kind), true);
    assert.equal(affectsKind("scripts/verify.mjs", kind), false);
    assert.equal(affectsKind("scripts/verifyRecord.test.mjs", kind), false);
  }
  assert.deepEqual(modes(["scripts/lib/portLock.mjs"]), ["none", "none"]);
  assert.deepEqual(modes(["scripts/lib/portLock.d.mts"]), ["none", "none"]);
});
