import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";
import { makeTestDirectory, makeTestScope } from "./testDirectory.ts";

test("makeTestScope cleanup は登録逆順で close する", async () => {
  const scope = makeTestScope();
  const order: string[] = [];
  scope.ownFn({ label: "first" }, () => {
    order.push("first");
  });
  scope.ownFn({ label: "second" }, () => {
    order.push("second");
  });
  await scope.cleanup();
  assert.deepEqual(order, ["second", "first"]);
});

test("makeTestDirectory cleanup は owned resource を閉じてからディレクトリを削除する", async () => {
  const directory = makeTestDirectory("scope-cleanup");
  const path = directory.path;
  let closed = false;
  directory.ownFn({ label: "db" }, () => {
    closed = true;
  });
  await directory.cleanup();
  assert.equal(closed, true);
  assert.equal(existsSync(path), false);
});

test("makeTestScope cleanup は1つが失敗しても残りの closer を実行する", async () => {
  const scope = makeTestScope();
  const order: string[] = [];
  scope.ownFn({ label: "first" }, () => {
    order.push("first");
  });
  scope.ownFn({ label: "fail" }, () => {
    throw new Error("fail-middle");
  });
  scope.ownFn({ label: "third" }, () => {
    order.push("third");
  });
  await assert.rejects(() => scope.cleanup(), /fail-middle/);
  assert.deepEqual(order, ["third", "first"]);
});

test("makeTestDirectory cleanup は closer が失敗してもディレクトリを削除する", async () => {
  const directory = makeTestDirectory("scope-cleanup-fail");
  const path = directory.path;
  directory.ownFn({ label: "fail" }, () => {
    throw new Error("fail-close");
  });
  await assert.rejects(() => directory.cleanup(), /fail-close/);
  assert.equal(existsSync(path), false);
});

test("makeTestScope cleanup は最初の例外を投げ、以降を suppressed に積む", async () => {
  const scope = makeTestScope();
  const first = new Error("first-fail");
  const second = new Error("second-fail");
  const third = new Error("third-fail");
  scope.ownFn({}, () => {
    throw first;
  });
  scope.ownFn({}, () => {
    throw second;
  });
  scope.ownFn({}, () => {
    throw third;
  });
  await assert.rejects(
    () => scope.cleanup(),
    (error: unknown) => {
      assert.equal(error, third);
      assert.deepEqual((error as { suppressed?: unknown[] }).suppressed, [second, first]);
      return true;
    },
  );
});

test("makeTestScope cleanup は全 closer が成功すれば例外を投げない", async () => {
  const scope = makeTestScope();
  scope.ownFn({ label: "only" }, () => {});
  await assert.doesNotReject(() => scope.cleanup());
});

test("makeTestDirectory cleanup は Promise を返す close の完了を待ってからディレクトリを削除する", async () => {
  const directory = makeTestDirectory("scope-cleanup-async");
  const path = directory.path;
  let closed = false;
  directory.ownFn({ label: "adapter" }, async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(existsSync(path), true);
    closed = true;
  });
  await directory.cleanup();
  assert.equal(closed, true);
  assert.equal(existsSync(path), false);
});

const SERVER_ROOT = join(import.meta.dirname, "..", "..");

function runLeakProbe(cwd: string, flags: string[]) {
  const probe = relative(cwd, join(import.meta.dirname, "leakProbe.ts"));
  const result = Bun.spawnSync([process.execPath, "test", ...flags, `./${probe}`], {
    cwd,
    stderr: "pipe",
    stdout: "pipe",
  });
  return { result, output: result.stdout.toString() + result.stderr.toString() };
}

test("makeTestDirectory は preload を読まない実行では明示的に失敗する", () => {
  const { result, output } = runLeakProbe(join(SERVER_ROOT, ".."), []);
  assert.notEqual(result.exitCode, 0);
  assert.match(output, /テストディレクトリのフックが未登録です/);
});

test("makeTestDirectory は cleanup を呼ばなくても、直列でも --parallel でも終了時に消える", () => {
  for (const flags of [[], ["--parallel"]]) {
    const { result, output } = runLeakProbe(SERVER_ROOT, flags);
    const match = /LEAK_PROBE_PATHS (\[.*\])/.exec(output);
    assert.ok(match, output);
    assert.notEqual(result.exitCode, 0, "後始末の失敗が子プロセスの終了コードに出ること");
    assert.match(output, /close failed/);
    const paths = JSON.parse(match[1]!) as string[];
    assert.equal(paths.length, 3);
    for (const path of paths) assert.equal(existsSync(path), false, `${flags.join(" ")}: ${path}`);
  }
});

test("makeTestDirectory の cleanup は2回呼んでも closer を再実行しない", async () => {
  const directory = makeTestDirectory("scope-cleanup-twice");
  let closed = 0;
  directory.ownFn(null, () => {
    closed += 1;
  });
  await directory.cleanup();
  await directory.cleanup();
  assert.equal(closed, 1);
});
