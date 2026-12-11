// catalog 0019: tracks に (work_id, id) の一意インデックスを足す。
import assert from "node:assert/strict";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { Database } from "bun:sqlite";
import { executeSqliteMigrations } from "../../src/adapters/real/sqliteMigrationExecutor.ts";
import { makeTestDirectory } from "../helpers/testDirectory.ts";

const CATALOG_DIR = join(import.meta.dir, "../../drizzle/catalog");
const TAG = "0019_tracks_work_unique_id";

function buildMigrationsDirBefore(destDir: string): void {
  cpSync(CATALOG_DIR, destDir, { recursive: true });
  const journalPath = join(destDir, "meta", "_journal.json");
  const journal = JSON.parse(readFileSync(journalPath, "utf-8")) as {
    entries: Array<{ tag: string }>;
  };
  const start = journal.entries.findIndex((entry) => entry.tag === TAG);
  assert.ok(start >= 0, `migration ${TAG} がjournalにありません`);
  for (const entry of journal.entries.slice(start)) {
    rmSync(join(destDir, `${entry.tag}.sql`));
    rmSync(join(destDir, "meta", `${entry.tag.slice(0, 4)}_snapshot.json`));
  }
  journal.entries = journal.entries.slice(0, start);
  writeFileSync(journalPath, JSON.stringify(journal, null, 2));
}

test("catalog migration 0019: 既存の正しい tracks は残り、作品内の同じトラックIDは拒否される", () => {
  const directory = makeTestDirectory("catalog-migration-tracks-unique");
  const beforeDir = join(directory.path, "before");
  mkdirSync(beforeDir, { recursive: true });
  buildMigrationsDirBefore(beforeDir);

  const sqlite = new Database(join(directory.path, "catalog.sqlite"), { create: true });
  sqlite.exec("PRAGMA foreign_keys = ON");
  executeSqliteMigrations(sqlite, beforeDir);
  sqlite.exec(
    `INSERT INTO works (id, title, title_sort_key, default_variant_id, status, physical_path, meta_path, track_count, urls_json)
     VALUES ('w-1', '作品', 'sakuhin', 'v-1', 'ok', '/lib/w-1', '/lib/w-1/mimimilli.json', 2, '[]'),
            ('w-2', '作品2', 'sakuhin2', 'v-1', 'ok', '/lib/w-2', '/lib/w-2/mimimilli.json', 1, '[]');
     INSERT INTO variants (id, work_id, position, name) VALUES ('v-1', 'w-1', 0, 'a'), ('v-2', 'w-1', 1, 'b'), ('v-1', 'w-2', 0, 'a');
     INSERT INTO tracks (id, variant_id, work_id, position, title, file) VALUES
       ('t-1', 'v-1', 'w-1', 0, 'a', 'a.wav'),
       ('t-2', 'v-2', 'w-1', 0, 'b', 'b.wav'),
       ('t-1', 'v-1', 'w-2', 0, 'c', 'c.wav');`,
  );

  executeSqliteMigrations(sqlite, CATALOG_DIR);

  assert.deepEqual(sqlite.query("SELECT count(*) AS n FROM tracks").get(), { n: 3 });
  assert.throws(
    () =>
      sqlite.exec(
        "INSERT INTO tracks (id, variant_id, work_id, position, title, file) VALUES ('t-1', 'v-2', 'w-1', 1, 'dup', 'dup.wav')",
      ),
    /UNIQUE/,
  );
  sqlite.close(true);
  directory.cleanup();
});
