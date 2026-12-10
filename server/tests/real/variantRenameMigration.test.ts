// catalog 0018 / user 0009: 作品内の構成を playlist から variant に改名する。値は変えない。
import assert from "node:assert/strict";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { Database } from "bun:sqlite";
import { executeSqliteMigrations } from "../../src/adapters/real/sqliteMigrationExecutor.ts";
import { makeTestDirectory } from "../helpers/testDirectory.ts";

const DRIZZLE_DIR = join(import.meta.dir, "../../drizzle");

function buildMigrationsDirBefore(kind: "catalog" | "user", tag: string, destDir: string): void {
  cpSync(join(DRIZZLE_DIR, kind), destDir, { recursive: true });
  const journalPath = join(destDir, "meta", "_journal.json");
  const journal = JSON.parse(readFileSync(journalPath, "utf-8")) as {
    entries: Array<{ tag: string }>;
  };
  const start = journal.entries.findIndex((entry) => entry.tag === tag);
  assert.ok(start >= 0, `migration ${tag} がjournalにありません`);
  for (const entry of journal.entries.slice(start)) {
    rmSync(join(destDir, `${entry.tag}.sql`));
    rmSync(join(destDir, "meta", `${entry.tag.slice(0, 4)}_snapshot.json`));
  }
  journal.entries = journal.entries.slice(0, start);
  writeFileSync(journalPath, JSON.stringify(journal, null, 2));
}

test("catalog migration 0018: playlists・playlist_id・default_playlist_id を variant に改名し、値を残す", () => {
  const directory = makeTestDirectory("catalog-migration-variant-rename");
  const beforeDir = join(directory.path, "before");
  mkdirSync(beforeDir, { recursive: true });
  buildMigrationsDirBefore("catalog", "0018_rename_playlist_to_variant", beforeDir);

  const sqlite = new Database(join(directory.path, "catalog.sqlite"), { create: true });
  sqlite.exec("PRAGMA foreign_keys = ON");
  executeSqliteMigrations(sqlite, beforeDir);
  sqlite.exec(
    `INSERT INTO works (id, title, title_sort_key, default_playlist_id, status, physical_path, meta_path, track_count, urls_json)
     VALUES ('w-1', '作品', 'sakuhin', 'p-1', 'ok', '/lib/w-1', '/lib/w-1/mimimilli.json', 1, '[]');
     INSERT INTO playlists (id, work_id, position, name) VALUES ('p-1', 'w-1', 0, 'default');
     INSERT INTO tracks (id, playlist_id, work_id, position, title, file) VALUES ('t-1', 'p-1', 'w-1', 0, 'track', 'track.wav');`,
  );

  executeSqliteMigrations(sqlite, join(DRIZZLE_DIR, "catalog"));

  assert.deepEqual(sqlite.query("SELECT id, work_id, position, name FROM variants").all(), [
    { id: "p-1", work_id: "w-1", position: 0, name: "default" },
  ]);
  assert.deepEqual(sqlite.query("SELECT id, variant_id FROM tracks").all(), [
    { id: "t-1", variant_id: "p-1" },
  ]);
  assert.deepEqual(sqlite.query("SELECT default_variant_id FROM works").all(), [
    { default_variant_id: "p-1" },
  ]);
  assert.deepEqual(
    sqlite.query("SELECT name FROM sqlite_master WHERE sql LIKE '%playlist%'").all(),
    [],
  );
  sqlite.exec("DELETE FROM variants WHERE id = 'p-1'");
  assert.deepEqual(sqlite.query("SELECT id FROM tracks").all(), []);
  sqlite.close(true);
  directory.cleanup();
});

test("user migration 0009: resume_playlist_id を resume_variant_id に改名し、値を残す", () => {
  const directory = makeTestDirectory("user-migration-variant-rename");
  const beforeDir = join(directory.path, "before");
  mkdirSync(beforeDir, { recursive: true });
  buildMigrationsDirBefore("user", "0009_rename_resume_playlist_to_variant", beforeDir);

  const sqlite = new Database(join(directory.path, "user.sqlite"), { create: true });
  executeSqliteMigrations(sqlite, beforeDir);
  sqlite.exec(
    `INSERT INTO work_states (work_id, added_at, resume_playlist_id, resume_track_id, resume_offset_sec)
     VALUES ('w-1', '2026-01-01T00:00:00.000Z', 'p-1', 't-1', 12.5)`,
  );

  executeSqliteMigrations(sqlite, join(DRIZZLE_DIR, "user"));

  assert.deepEqual(
    sqlite
      .query(
        "SELECT resume_variant_id, resume_track_id, resume_offset_sec FROM work_states WHERE work_id = 'w-1'",
      )
      .all(),
    [{ resume_variant_id: "p-1", resume_track_id: "t-1", resume_offset_sec: 12.5 }],
  );
  sqlite.close(true);
  directory.cleanup();
});

test("user migration 0010: last_completed_at を足し、既存の行は NULL", () => {
  const directory = makeTestDirectory("user-migration-last-completed-at");
  const beforeDir = join(directory.path, "before");
  mkdirSync(beforeDir, { recursive: true });
  buildMigrationsDirBefore("user", "0010_work_states_last_completed_at", beforeDir);

  const sqlite = new Database(join(directory.path, "user.sqlite"), { create: true });
  executeSqliteMigrations(sqlite, beforeDir);
  sqlite.exec(
    `INSERT INTO work_states (work_id, added_at, last_played_at)
     VALUES ('w-1', '2026-01-01T00:00:00.000Z', '2026-02-01T00:00:00.000Z')`,
  );

  executeSqliteMigrations(sqlite, join(DRIZZLE_DIR, "user"));

  assert.deepEqual(
    sqlite.query("SELECT last_played_at, last_completed_at FROM work_states").all(),
    [{ last_played_at: "2026-02-01T00:00:00.000Z", last_completed_at: null }],
  );
  sqlite.close(true);
  directory.cleanup();
});
