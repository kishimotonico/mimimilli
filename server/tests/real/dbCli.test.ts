import { Database } from "bun:sqlite";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { runDbCli } from "../../src/dbCli.ts";

let root: string;
let env: NodeJS.ProcessEnv;
let userDb: string;

before(() => {
  root = mkdtempSync(join(tmpdir(), "db-cli-"));
  mkdirSync(join(root, "db"));
  userDb = join(root, "db", "user.sqlite");
  const db = new Database(userDb, { create: true });
  db.run("CREATE TABLE t (id INTEGER PRIMARY KEY, name TEXT)");
  db.run("INSERT INTO t (name) VALUES ('a'), (NULL)");
  db.close();
  env = { MIMIMILLI_DATA_DIR: root };
});

after(() => rmSync(root, { recursive: true, force: true }));

test("行を返すSQLは対象パス付きの表で出す", () => {
  const result = runDbCli(["user", "SELECT id, name FROM t ORDER BY id"], env);
  assert.equal(result.exitCode, 0);
  assert.ok(result.stdout[0]?.includes(userDb));
  assert.ok(result.stdout.includes("(2 rows)"));
  assert.ok(result.stdout.some((line) => /^2\s+\| NULL$/.test(line)));
});

test("列名が重複しても全列を出す", () => {
  const result = runDbCli(["user", "SELECT id, id, name, name FROM t WHERE id = 1"], env);
  assert.equal(result.exitCode, 0);
  assert.ok(result.stdout.some((line) => /^1\s+\| 1\s+\| \S+\s+\| \S+$/.test(line)));
});

test("0行でも行数を出す", () => {
  const result = runDbCli(["user", "SELECT * FROM t WHERE id < 0"], env);
  assert.equal(result.exitCode, 0);
  assert.ok(result.stdout.includes("(0 rows)"));
});

test("既定は読み取り専用で、書き込みは--writeを促して失敗する", () => {
  const result = runDbCli(["user", "INSERT INTO t (name) VALUES ('x')"], env);
  assert.equal(result.exitCode, 1);
  assert.ok(result.stderr.some((line) => line.includes("--write")));
  assert.ok(runDbCli(["user", "SELECT * FROM t"], env).stdout.includes("(2 rows)"));
});

test("--writeで書き込み、変更件数を出す", () => {
  const result = runDbCli(["user", "--write", "UPDATE t SET name = 'z'"], env);
  assert.equal(result.exitCode, 0);
  assert.ok(result.stdout.includes("changes: 2"));
  const check = runDbCli(["user", "SELECT name FROM t WHERE name = 'z'"], env);
  assert.ok(check.stdout.includes("(2 rows)"));
});

test("DBファイルが無ければ作らずに失敗する", () => {
  const result = runDbCli(["catalog", "SELECT 1"], env);
  assert.equal(result.exitCode, 1);
  assert.ok(result.stderr.some((line) => line.includes("存在しません")));
  assert.equal(runDbCli(["catalog", "--write", "CREATE TABLE x (a)"], env).exitCode, 1);
  assert.ok(!new Bun.Glob("db/catalog.sqlite").scanSync({ cwd: root }).next().value);
});

test("dlsite-cacheはMIMIMILLI_DLSITE_CACHE_DBの上書きに従う", () => {
  const path = join(root, "other.sqlite");
  new Database(path, { create: true }).close();
  const result = runDbCli(["dlsite-cache", "SELECT 1 AS one"], {
    ...env,
    MIMIMILLI_DLSITE_CACHE_DB: path,
  });
  assert.equal(result.exitCode, 0);
  assert.ok(result.stdout[0]?.includes(path));
});

test("複数文の判定はコメントと引用符の中身を読み飛ばす", () => {
  const rejected = [
    "SELECT 1 /* it's */; DELETE FROM t",
    "SELECT 1 -- don't\n; DELETE FROM t",
    "SELECT ';'; DELETE FROM t",
  ];
  for (const sql of rejected) assert.equal(runDbCli(["user", sql], env).exitCode, 1, sql);
  const accepted = [
    "SELECT 1; -- trailing comment",
    "SELECT 1; /* trailing */",
    "SELECT '--' AS a, '/*' AS b",
    "SELECT 'it''s' AS a;",
  ];
  for (const sql of accepted) assert.equal(runDbCli(["user", sql], env).exitCode, 0, sql);
});

test("WALのDBへの--write後に-walを残さず本体へ反映する", () => {
  const walRoot = mkdtempSync(join(tmpdir(), "db-cli-wal-"));
  try {
    mkdirSync(join(walRoot, "db"));
    const path = join(walRoot, "db", "user.sqlite");
    const db = new Database(path, { create: true });
    db.run("PRAGMA journal_mode = WAL");
    db.run("CREATE TABLE t (a)");
    db.close();
    const walEnv = { MIMIMILLI_DATA_DIR: walRoot };
    assert.equal(runDbCli(["user", "--write", "INSERT INTO t VALUES (1)"], walEnv).exitCode, 0);
    assert.ok(!existsSync(`${path}-wal`) || statSync(`${path}-wal`).size === 0);
  } finally {
    rmSync(walRoot, { recursive: true, force: true });
  }
});

test("用法の誤りとSQLエラーは0以外で終わる", () => {
  for (const argv of [[], ["user"], ["nope", "SELECT 1"], ["user", "SELECT 1", "extra"]]) {
    const result = runDbCli(argv, env);
    assert.equal(result.exitCode, 1);
    assert.ok(result.stderr[0]?.startsWith("usage:"));
  }
  const multi = runDbCli(["user", "SELECT 1; DELETE FROM t"], env);
  assert.equal(multi.exitCode, 1);
  assert.equal(runDbCli(["user", "SELECT ';' AS s;"], env).exitCode, 0);
  const result = runDbCli(["user", "SELECT * FROM missing"], env);
  assert.equal(result.exitCode, 1);
  assert.ok(result.stderr.some((line) => line.includes("missing")));
});
