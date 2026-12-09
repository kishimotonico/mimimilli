import assert from "node:assert/strict";
import test from "node:test";

import { classifyChanges, reachTests, resolveImports } from "./lib/relatedTests.mjs";

test("docs と backlog の変更は対象のテストなしになる", () => {
  const plan = classifyChanges(["docs/HANDOFF.md", "backlog/tasks/a.md", "scripts/x.mjs"]);
  assert.equal(plan.client.mode, "none");
  assert.equal(plan.server.mode, "none");
});

test("client の src の変更は client の related だけになる", () => {
  const plan = classifyChanges(["client/src/a.tsx", "client/tests/unit/a.test.tsx"]);
  assert.equal(plan.client.mode, "related");
  assert.equal(plan.server.mode, "none");
});

test("smoke の spec の変更は test の対象にならない", () => {
  const plan = classifyChanges(["client/tests/smoke/a.smoke.spec.ts"]);
  assert.equal(plan.client.mode, "none");
});

test("共有の設定や setup は一式を流す", () => {
  assert.equal(classifyChanges(["package.json"]).client.mode, "all");
  assert.equal(classifyChanges(["pnpm-lock.yaml"]).server.mode, "all");
  assert.equal(classifyChanges(["client/vitest.config.ts"]).client.mode, "all");
  assert.equal(classifyChanges(["client/tests/unit/setup.ts"]).client.mode, "all");
  assert.equal(classifyChanges(["server/tests/preload.ts"]).server.mode, "all");
  assert.equal(classifyChanges(["server/drizzle/0001.sql"]).server.mode, "all");
  assert.equal(classifyChanges(["shared/package.json"]).client.mode, "all");
});

test("shared のソースは client と server の両方の related になる", () => {
  const plan = classifyChanges(["shared/src/library.ts"]);
  assert.equal(plan.client.mode, "related");
  assert.equal(plan.server.mode, "related");
});

test("resolveImports は相対 import と shared を解決し、外部パッケージを捨てる", () => {
  const exists = (file) => ["server/src/b.ts", "server/src/c/index.ts"].includes(file);
  const source = `import a from "zod";\nimport { b } from "./b.ts";\nimport c from "./c";\nconst d = await import("@mimimilli/shared");`;
  assert.deepEqual(resolveImports("server/src/a.ts", source, exists), [
    "server/src/b.ts",
    "server/src/c/index.ts",
    "shared/src/index.ts",
  ]);
});

test("reachTests は変更から import を逆にたどってテストだけを返す", () => {
  const graph = new Map([
    ["server/tests/a.test.ts", ["server/src/x.ts"]],
    ["server/tests/b.test.ts", ["server/tests/helpers/h.ts"]],
    ["server/tests/c.test.ts", ["server/src/other.ts"]],
    ["server/tests/helpers/h.ts", ["server/src/x.ts"]],
    ["server/src/x.ts", ["shared/src/index.ts"]],
    ["server/src/other.ts", []],
    ["shared/src/index.ts", ["shared/src/s.ts"]],
    ["shared/src/s.ts", []],
  ]);
  const isTest = (file) => file.endsWith(".test.ts");
  assert.deepEqual(reachTests({ graph, changed: ["server/src/x.ts"], isTest }), [
    "server/tests/a.test.ts",
    "server/tests/b.test.ts",
  ]);
  assert.deepEqual(reachTests({ graph, changed: ["shared/src/s.ts"], isTest }), [
    "server/tests/a.test.ts",
    "server/tests/b.test.ts",
  ]);
  assert.deepEqual(reachTests({ graph, changed: ["server/tests/c.test.ts"], isTest }), [
    "server/tests/c.test.ts",
  ]);
});
