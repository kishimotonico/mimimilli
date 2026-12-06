// migration 0017: works にカバー元ファイルの size / mtime と integrity_error を足す。
// 既存の寸法は元ファイルの stat と組にならないため NULL に戻し、次のスキャンで測り直させる。
import assert from "node:assert/strict";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { Database } from "bun:sqlite";
import { executeSqliteMigrations } from "../../src/adapters/real/sqliteMigrationExecutor.ts";
import { makeTestDirectory } from "../helpers/testDirectory.ts";

const CATALOG_MIGRATIONS_DIR = join(import.meta.dir, "../../drizzle/catalog");
const TAG = "0017_cover_source_and_integrity";

function buildMigrationsDirBefore(destDir: string): void {
  cpSync(CATALOG_MIGRATIONS_DIR, destDir, { recursive: true });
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

test("migration 0017: 既存の寸法を NULL に戻し、新しい列を NULL で持つ", () => {
  const directory = makeTestDirectory("catalog-migration-cover-source");
  const beforeDir = join(directory.path, "before");
  mkdirSync(beforeDir, { recursive: true });
  buildMigrationsDirBefore(beforeDir);

  const sqlite = new Database(join(directory.path, "catalog.sqlite"), { create: true });
  sqlite.exec("PRAGMA foreign_keys = ON");
  executeSqliteMigrations(sqlite, beforeDir);
  sqlite.exec(
    `INSERT INTO works (id, title, title_sort_key, cover_image, cover_width, cover_height, status, physical_path, meta_path, track_count, urls_json)
     VALUES ('w-1', '作品', 'sakuhin', 'cover.jpg', 6, 4, 'ok', '/lib/w-1', '/lib/w-1/mimimilli.json', 2, '[]');
     INSERT INTO playlists (id, work_id, position, name) VALUES ('p-1', 'w-1', 0, 'default');
     INSERT INTO tracks (id, playlist_id, work_id, position, title, file) VALUES ('t-1', 'p-1', 'w-1', 0, 'track', 'track.wav');`,
  );

  executeSqliteMigrations(sqlite, CATALOG_MIGRATIONS_DIR);

  assert.deepEqual(sqlite.query("SELECT id FROM playlists").all(), [{ id: "p-1" }]);
  assert.deepEqual(sqlite.query("SELECT id FROM tracks").all(), [{ id: "t-1" }]);

  const row = sqlite
    .query(
      `SELECT title, cover_image AS coverImage, cover_width AS coverWidth, cover_height AS coverHeight,
              cover_source_size AS coverSourceSize, cover_source_mtime_ms AS coverSourceMtimeMs,
              integrity_error AS integrityError, track_count AS trackCount
       FROM works WHERE id = 'w-1'`,
    )
    .get();
  assert.deepEqual(row, {
    title: "作品",
    coverImage: "cover.jpg",
    coverWidth: null,
    coverHeight: null,
    coverSourceSize: null,
    coverSourceMtimeMs: null,
    integrityError: null,
    trackCount: 2,
  });
  assert.throws(() =>
    sqlite.exec(
      `INSERT INTO works (id, title, title_sort_key, cover_image, cover_width, cover_height, status, physical_path, meta_path, track_count, urls_json)
       VALUES ('w-2', '作品2', 'sakuhin2', 'cover.jpg', 6, 4, 'ok', '/lib/w-2', '/lib/w-2/mimimilli.json', 0, '[]')`,
    ),
  );
  sqlite.close(true);
  directory.cleanup();
});
