// user migration 0008: smart_folders を検索条件の形（query_json・sort_fixed）に作り直し、
// 既定のビューを入れ直させるため smart_folders_seeded を消す。行は変換しない。
import assert from "node:assert/strict";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { Database } from "bun:sqlite";
import { SMART_FOLDER_TEMPLATES } from "@mimimilli/shared";
import { openDb } from "../../src/adapters/real/db.ts";
import { initializeSmartFolders } from "../../src/adapters/real/smartFolderMethods.ts";
import { executeSqliteMigrations } from "../../src/adapters/real/sqliteMigrationExecutor.ts";
import { makeTestDirectory } from "../helpers/testDirectory.ts";
import { createWorkRepos } from "../helpers/workTestUtils.ts";

const USER_MIGRATIONS_DIR = join(import.meta.dir, "../../drizzle/user");
const TAG = "0008_library_query_saved_views";

function buildMigrationsDirBefore(destDir: string): void {
  cpSync(USER_MIGRATIONS_DIR, destDir, { recursive: true });
  const journalPath = join(destDir, "meta", "_journal.json");
  const journal = JSON.parse(readFileSync(journalPath, "utf-8")) as {
    entries: Array<{ tag: string }>;
  };
  const start = journal.entries.findIndex((entry) => entry.tag === TAG);
  assert.ok(start >= 0, `migration ${TAG} がjournalにありません`);
  for (const { tag } of journal.entries.slice(start)) {
    rmSync(join(destDir, `${tag}.sql`));
    rmSync(join(destDir, "meta", `${tag.slice(0, 4)}_snapshot.json`));
  }
  journal.entries = journal.entries.slice(0, start);
  writeFileSync(journalPath, JSON.stringify(journal, null, 2));
}

test("migration 0008: 旧形の smart_folders を作り直し、seeded を消し、起動の初期化でテンプレートが入る", () => {
  const directory = makeTestDirectory("user-migration-smart-folders");
  const beforeDir = join(directory.path, "before");
  mkdirSync(beforeDir, { recursive: true });
  buildMigrationsDirBefore(beforeDir);
  const catalogPath = join(directory.path, "catalog.sqlite");
  const userPath = join(directory.path, "user.sqlite");

  const old = new Database(userPath, { create: true });
  executeSqliteMigrations(old, beforeDir);
  old.exec(
    `INSERT INTO smart_folders (id, name, condition_json, sort, group_by_json, group_sort, position, created_at)
     VALUES ('mine', '自分のビュー', '{"type":"and","children":[]}', 'added-desc', NULL, NULL, 0, '2026-01-01T00:00:00.000Z');
     INSERT INTO app_settings (key, value) VALUES ('smart_folders_seeded', '1');
     INSERT INTO app_settings (key, value) VALUES ('other', 'kept');`,
  );
  old.close();

  const db = openDb({ kind: "files", catalogPath, userPath });
  try {
    const columns = db.sqlite
      .query("SELECT name FROM pragma_table_info('smart_folders') ORDER BY cid")
      .all()
      .map((row) => (row as { name: string }).name);
    assert.deepEqual(columns, [
      "id",
      "name",
      "query_json",
      "sort",
      "sort_fixed",
      "group_by_json",
      "group_sort",
      "position",
      "created_at",
    ]);
    assert.deepEqual(db.sqlite.query("SELECT id FROM user.smart_folders").all(), []);
    assert.deepEqual(db.sqlite.query("SELECT key FROM user.app_settings ORDER BY key").all(), [
      { key: "other" },
    ]);
    assert.throws(() =>
      db.sqlite.exec(
        `INSERT INTO user.smart_folders (id, name, query_json, sort, sort_fixed, position, created_at)
         VALUES ('bad', 'x', '{}', NULL, 1, 0, 'now')`,
      ),
    );
    db.sqlite.exec(
      `INSERT INTO user.smart_folders (id, name, query_json, sort, sort_fixed, position, created_at)
       VALUES ('ok', 'x', '{}', 'random', 1, 0, 'now'); DELETE FROM user.smart_folders WHERE id = 'ok';`,
    );

    const { user } = createWorkRepos(db);
    initializeSmartFolders(user);
    const folders = user.listSmartFolders();
    const expected = SMART_FOLDER_TEMPLATES.filter((template) => template.seeded);
    assert.deepEqual(
      folders.map((folder) => folder.id),
      expected.map((template) => template.id),
    );
    for (const template of expected) {
      const folder = folders.find((row) => row.id === template.id)!;
      assert.deepEqual(folder.query, template.query);
      assert.deepEqual(folder.sort, template.sort);
      assert.deepEqual(folder.groupBy, template.groupBy);
    }
  } finally {
    db.close();
  }
});
