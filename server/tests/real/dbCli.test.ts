import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { runDbCli, type Sqlite3Outcome } from "../../src/dbCli.ts";

let root: string;
let env: NodeJS.ProcessEnv;

before(() => {
  root = mkdtempSync(join(tmpdir(), "db-cli-"));
  mkdirSync(join(root, "db"));
  writeFileSync(join(root, "db", "user.sqlite"), "");
  env = { MIMIMILLI_DATA_DIR: root };
});

after(() => rmSync(root, { recursive: true, force: true }));

function run(argv: string[], outcome: Sqlite3Outcome = { exitCode: 0, notFound: false }) {
  const calls: string[][] = [];
  const announced: string[] = [];
  const result = runDbCli(argv, env, {
    runSqlite3: (args) => {
      calls.push(args);
      return outcome;
    },
    announce: (line) => announced.push(line),
  });
  return { result, calls, announced };
}

test("解決したパスを先に出し、残りの引数をそのまま sqlite3 へ渡す", () => {
  const path = join(root, "db", "user.sqlite");
  const { result, calls, announced } = run(["user", "-readonly", "SELECT 1; SELECT 2"]);
  assert.equal(result.exitCode, 0);
  assert.deepEqual(calls, [[path, "-readonly", "SELECT 1; SELECT 2"]]);
  assert.deepEqual(announced, [`user: ${path}`]);
});

test("引数が無ければDBパスだけで起動する", () => {
  assert.deepEqual(run(["user"]).calls, [[join(root, "db", "user.sqlite")]]);
});

test("dlsite-cache は MIMIMILLI_DLSITE_CACHE_DB の上書きに従う", () => {
  const path = join(root, "other.sqlite");
  writeFileSync(path, "");
  const calls: string[][] = [];
  runDbCli(
    ["dlsite-cache"],
    { ...env, MIMIMILLI_DLSITE_CACHE_DB: path },
    {
      runSqlite3: (args) => {
        calls.push(args);
        return { exitCode: 0, notFound: false };
      },
      announce: () => {},
    },
  );
  assert.deepEqual(calls, [[path]]);
});

test("sqlite3 の終了コードをそのまま返す", () => {
  assert.equal(run(["user"], { exitCode: 8, notFound: false }).result.exitCode, 8);
  assert.equal(run(["user"], { exitCode: null, notFound: false }).result.exitCode, 1);
});

test("DBファイルが無ければ sqlite3 を起動せず失敗する", () => {
  const { result, calls } = run(["catalog", "SELECT 1"]);
  assert.equal(result.exitCode, 1);
  assert.ok(result.stderr.some((line) => line.includes("存在しません")));
  assert.equal(calls.length, 0);
});

test("sqlite3 が無ければ入れ方を案内して失敗する", () => {
  const { result } = run(["user"], { exitCode: null, notFound: true });
  assert.equal(result.exitCode, 1);
  assert.ok(result.stderr.some((line) => line.includes("winget install SQLite.SQLite")));
});

test("DB名が無い・不明なときは用法を出して失敗する", () => {
  for (const argv of [[], ["nope", "SELECT 1"]]) {
    const { result, calls } = run(argv);
    assert.equal(result.exitCode, 1);
    assert.ok(result.stderr[0]?.startsWith("usage:"));
    assert.equal(calls.length, 0);
  }
});
