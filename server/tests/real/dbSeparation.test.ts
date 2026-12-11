import assert from "node:assert/strict";
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { Database } from "bun:sqlite";
import { EMPTY_QUERY } from "@mimimilli/shared";
import { createTestRealAdapter } from "../helpers/realAdapter.ts";
import { makeSampleLibrary } from "../helpers/sampleLibrary.ts";
import { configureRoot } from "../helpers/rootFolder.ts";
import { runScan } from "../helpers/scanLibrary.ts";
import { nextRecordedAt } from "../helpers/recordedAt.ts";

test("catalog削除後の再スキャンでもuser状態を保持し、ATTACH JOINで作品を読める", async () => {
  const library = makeSampleLibrary();
  const catalogPath = join(library.baseDir, "data", "db", "catalog.sqlite");
  const userPath = join(library.baseDir, "data", "db", "user.sqlite");
  const database = { kind: "files" as const, catalogPath, userPath };

  const adapter = library.own(createTestRealAdapter({ database }));
  await configureRoot(adapter, library.root);
  await runScan(adapter);
  const before = await adapter.getWork(library.existingWorkId);
  assert.ok(before);
  const addedAt = before.addedAt;
  const variant = before.variants[0]!;
  const resumedTrack = variant.tracks[1]!;
  assert.ok(await adapter.patchWorkBookmark(library.existingWorkId, { bookmarked: true }));
  assert.ok(
    await adapter.saveResume(library.existingWorkId, {
      variantId: variant.id,
      trackId: resumedTrack.id,
      offsetSec: 12.5,
      at: nextRecordedAt(),
    }),
  );
  assert.ok(await adapter.touchLastPlayed(library.existingWorkId, nextRecordedAt()));
  assert.ok(
    await adapter.createTagPrefix({
      prefix: "気分",
      label: "気分",
      color: null,
      protected: false,
    }),
  );
  assert.ok(
    await adapter.insertSmartFolder({
      id: "sf-00000000-0000-4000-8000-000000000001",
      name: "保持フォルダー",
      query: EMPTY_QUERY,
      sort: { id: "added-desc", fixed: false },
      groupBy: null,
      groupSort: null,
      createdAt: "2026-07-19T00:00:00.000Z",
    }),
  );
  await adapter.close();

  assert.ok(existsSync(catalogPath));
  assert.ok(existsSync(userPath));
  const catalog = new Database(catalogPath, { readonly: true });
  catalog.run("ATTACH DATABASE ? AS user", [userPath]);
  const joined = catalog
    .query(
      "SELECT works.id, work_states.bookmarked FROM works " +
        "JOIN user.work_states ON work_states.work_id = works.id WHERE works.id = ?",
    )
    .get(library.existingWorkId) as { id: string; bookmarked: number } | null;
  assert.deepEqual(joined, { id: library.existingWorkId, bookmarked: 1 });
  const variantRows = catalog
    .query("SELECT id, work_id AS workId, position, name FROM variants WHERE work_id = ?")
    .all(library.existingWorkId) as Array<{
    id: string;
    workId: string;
    position: number;
    name: string;
  }>;
  assert.equal(variantRows.length, 1);
  assert.equal(variantRows[0]?.name, "default");
  assert.match(variantRows[0]!.id, /^[0-9a-f-]{36}$/);
  const trackRows = catalog
    .query(
      "SELECT id, variant_id AS variantId, position FROM tracks WHERE work_id = ? ORDER BY position",
    )
    .all(library.existingWorkId) as Array<{ id: string; variantId: string; position: number }>;
  assert.equal(trackRows.length, 2);
  assert.ok(trackRows.every((track) => track.variantId === variantRows[0]!.id));
  assert.equal(
    catalog
      .query("PRAGMA main.table_info(works)")
      .all()
      .some((row) =>
        ["added_at", "bookmarked", "last_played_at", "resume_position"].includes(
          (row as { name: string }).name,
        ),
      ),
    false,
  );
  assert.equal(catalog.query("PRAGMA user.foreign_key_list(work_states)").all().length, 0);
  catalog.close(true);

  rmSync(catalogPath);
  const rebuilt = library.own(createTestRealAdapter({ database }));
  assert.deepEqual(await rebuilt.getSettings(), {
    rootFolder: library.root,
    lastScanTime: null,
  });
  await runScan(rebuilt);

  const after = await rebuilt.getWork(library.existingWorkId);
  assert.ok(after);
  assert.equal(after.addedAt, addedAt);
  assert.equal(after.bookmarked, true);
  assert.deepEqual(after.resume, {
    variantId: variant.id,
    trackId: resumedTrack.id,
    offsetSec: 12.5,
  });
  assert.ok(after.lastPlayedAt);
  assert.ok((await rebuilt.listTagPrefixes()).some((prefix) => prefix.prefix === "気分"));
  assert.ok((await rebuilt.listSmartFolders()).some((folder) => folder.name === "保持フォルダー"));
});
