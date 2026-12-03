// mimimilli.json 書き戻し（要件 v4 §3.1: DB 編集とメタファイル更新を同一操作内で行う）のテスト。
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { emptyDlsiteState } from "@mimimilli/shared";
import { SourceChangedError, SourceConflictError } from "../../src/errors.ts";
import { CatalogWorkRepository } from "../../src/adapters/real/catalogWorkRepository.ts";
import { replaceWithRollback } from "../../src/adapters/real/atomicFile.ts";
import { createTestRealAdapter } from "../helpers/realAdapter.ts";
import { makeSampleLibrary, writeWav } from "../helpers/sampleLibrary.ts";
import { makeTestDirectory } from "../helpers/testDirectory.ts";
import { nts } from "../helpers/tag.ts";
import { configureRoot } from "../helpers/rootFolder.ts";
import { runScan } from "../helpers/scanLibrary.ts";

async function setup(t: TestContext) {
  const lib = makeSampleLibrary();
  t.after(lib.cleanup);
  // スキーマ外のユーザー定義フィールドを仕込む
  const metaPath = join(lib.root, "dlsite", "RJ900002_既存メタ", "mimimilli.json");
  const raw = JSON.parse(readFileSync(metaPath, "utf-8"));
  raw.myNote = "ユーザーの手書きメモ";
  writeFileSync(metaPath, JSON.stringify(raw, null, 2));

  const adapter = lib.own(createTestRealAdapter({ database: { kind: "memory" } }));
  await configureRoot(adapter, lib.root);
  await runScan(adapter);
  return { ...lib, adapter, metaPath };
}

async function sourceOf(adapter: Awaited<ReturnType<typeof setup>>["adapter"], id: string) {
  const snapshot = await adapter.getWorkEditSnapshot(id);
  if (!snapshot) throw new Error(`snapshot missing: ${id}`);
  return snapshot;
}

test("patchWork の title / tags がメタファイルへ反映され、スキーマ外フィールドは保持される", async (t) => {
  const { adapter, existingWorkId, metaPath } = await setup(t);

  const snapshot = await sourceOf(adapter, existingWorkId);
  const updated = await adapter.patchWorkSource(existingWorkId, {
    sourceRevision: snapshot.sourceRevision,
    title: "改題された作品",
    tags: nts(["cv/水瀬なずな", "新タグ"]),
  });
  assert.equal(updated?.snapshot.title, "改題された作品");

  const meta = JSON.parse(readFileSync(metaPath, "utf-8"));
  assert.equal(meta.title, "改題された作品");
  assert.deepEqual(meta.tags, ["cv/水瀬なずな", "新タグ"]);
  assert.equal(meta.myNote, "ユーザーの手書きメモ"); // 知らないフィールドを消さない
  assert.equal(meta.id, existingWorkId);
});

test("mimimilli.jsonの外部更新後は古いsourceRevisionで上書きしない", async (t) => {
  const { adapter, existingWorkId, metaPath } = await setup(t);
  const snapshot = await sourceOf(adapter, existingWorkId);
  const raw = JSON.parse(readFileSync(metaPath, "utf-8"));
  raw.title = "外部で変更したタイトル";
  writeFileSync(metaPath, JSON.stringify(raw, null, 2));

  await assert.rejects(
    adapter.patchWorkSource(existingWorkId, {
      title: "アプリからのタイトル",
      sourceRevision: snapshot.sourceRevision,
    }),
    SourceChangedError,
  );
  assert.equal(JSON.parse(readFileSync(metaPath, "utf-8")).title, "外部で変更したタイトル");
});

test("Windows互換置換でinstallと復元が失敗してもrollbackを保持する", () => {
  const files = new Set(["meta", "temp"]);
  assert.throws(
    () =>
      replaceWithRollback("meta", "temp", "rollback", {
        exists: (path) => files.has(path),
        rename: (from, to) => {
          if (from === "temp" && to === "meta") throw new Error("install failed");
          if (from === "rollback" && to === "meta") throw new Error("restore failed");
          files.delete(from);
          files.add(to);
        },
        unlink: (path) => files.delete(path),
      }),
    (error: Error) => error.message === "作品情報の復元に失敗しました",
  );
  assert.ok(files.has("rollback"));
});

test("catalog再投影に失敗しても確定済みmimimilli.jsonは残り、scanで収束する", async (t) => {
  const { adapter, existingWorkId, metaPath } = await setup(t);
  const snapshot = await sourceOf(adapter, existingWorkId);
  const originalUpsert = CatalogWorkRepository.prototype.upsertWorkCatalog;
  CatalogWorkRepository.prototype.upsertWorkCatalog = () => {
    throw new Error("catalog projection failed");
  };
  let result;
  try {
    result = await adapter.patchWorkSource(existingWorkId, {
      title: "mimimilli.jsonだけは確定する",
      sourceRevision: snapshot.sourceRevision,
    });
  } finally {
    CatalogWorkRepository.prototype.upsertWorkCatalog = originalUpsert;
  }
  assert.equal(result?.snapshot.title, "mimimilli.jsonだけは確定する");
  assert.deepEqual(result?.projection, { status: "pending", reason: "error" });
  assert.equal(JSON.parse(readFileSync(metaPath, "utf-8")).title, "mimimilli.jsonだけは確定する");
  assert.equal((await adapter.getWork(existingWorkId))?.title, "既存メタの作品");
  await runScan(adapter, { full: true });
  assert.equal((await adapter.getWork(existingWorkId))?.title, "mimimilli.jsonだけは確定する");
});

test("patchWork の urls がメタファイルへ反映される", async (t) => {
  const { adapter, existingWorkId, metaPath } = await setup(t);
  const urls = [{ label: "公式", url: "https://example.com/work" }];
  const snapshot = await sourceOf(adapter, existingWorkId);
  const updated = await adapter.patchWorkSource(existingWorkId, {
    sourceRevision: snapshot.sourceRevision,
    urls,
  });
  assert.deepEqual(updated?.snapshot.urls, urls);
  const meta = JSON.parse(readFileSync(metaPath, "utf-8"));
  assert.deepEqual(meta.urls, urls);
  assert.equal(meta.myNote, "ユーザーの手書きメモ");
});

test("bookmarked の PATCH はメタファイルを変更しない（DB 固有情報）", async (t) => {
  const { adapter, existingWorkId, metaPath } = await setup(t);
  const before = readFileSync(metaPath, "utf-8");

  const updated = await adapter.patchWorkBookmark(existingWorkId, { bookmarked: true });
  assert.equal(updated?.bookmarked, true);
  assert.equal(readFileSync(metaPath, "utf-8"), before);
});

test("存在しない作品の patchWork は null", async (t) => {
  const { adapter } = await setup(t);
  assert.equal(
    await adapter.patchWorkSource("no-such-id", { sourceRevision: "x", title: "x" }),
    null,
  );
});

test("メタ書き戻し失敗時は DB の title / tags もロールバックされる", async (t) => {
  const { adapter, existingWorkId, metaPath } = await setup(t);
  const before = await adapter.getWork(existingWorkId);
  rmSync(metaPath);

  await assert.rejects(
    adapter.patchWorkSource(existingWorkId, {
      sourceRevision: "stale",
      title: "反映されないタイトル",
      tags: nts(["反映されないタグ"]),
    }),
    SourceConflictError,
  );

  const after = await adapter.getWork(existingWorkId);
  assert.equal(after?.title, before?.title);
  assert.deepEqual(after?.tags, before?.tags);
});

test("単一ファイル形式作品の patch が同居する mimimilli.json を書き換えない", async (t) => {
  const dir = makeTestDirectory("coexisting-meta");
  t.after(dir.cleanup);
  const sharedDir = join(dir.path, "shared");
  mkdirSync(sharedDir, { recursive: true });

  const folderWorkId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const singleWorkId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const folderPlaylistId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  const singlePlaylistId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
  const folderTrackId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
  const singleTrackId = "ffffffff-ffff-4fff-8fff-ffffffffffff";

  writeWav(join(sharedDir, "folder-track.wav"), 1);
  writeWav(join(sharedDir, "foo.wav"), 2);

  const folderMetaPath = join(sharedDir, "mimimilli.json");
  writeFileSync(
    folderMetaPath,
    JSON.stringify(
      {
        formatVersion: 1,
        id: folderWorkId,
        title: "フォルダー形式作品",
        tags: ["フォルダータグ"],
        playlists: [
          {
            id: folderPlaylistId,
            name: "default",
            tracks: [{ id: folderTrackId, title: "folder", file: "folder-track.wav" }],
          },
        ],
        defaultPlaylistId: folderPlaylistId,
        urls: [],
        dlsite: emptyDlsiteState(),
      },
      null,
      2,
    ),
  );

  const singleMetaPath = join(sharedDir, "foo.mimimilli.json");
  writeFileSync(
    singleMetaPath,
    JSON.stringify(
      {
        formatVersion: 1,
        id: singleWorkId,
        title: "単一ファイル作品",
        tags: ["単一タグ"],
        playlists: [
          {
            id: singlePlaylistId,
            name: "default",
            tracks: [{ id: singleTrackId, title: "foo", file: "foo.wav" }],
          },
        ],
        defaultPlaylistId: singlePlaylistId,
        urls: [],
        dlsite: emptyDlsiteState(),
      },
      null,
      2,
    ),
  );

  const adapter = dir.own(createTestRealAdapter({ database: { kind: "memory" } }));
  await configureRoot(adapter, dir.path);
  await runScan(adapter);

  const folderMetaBefore = readFileSync(folderMetaPath, "utf-8");

  const snapshot = await adapter.getWorkEditSnapshot(singleWorkId);
  assert.ok(snapshot);
  const updated = await adapter.patchWorkSource(singleWorkId, {
    sourceRevision: snapshot.sourceRevision,
    title: "単一ファイル改題",
    tags: nts(["単一タグ", "追記タグ"]),
  });
  assert.equal(updated?.snapshot.title, "単一ファイル改題");
  assert.equal(readFileSync(folderMetaPath, "utf-8"), folderMetaBefore);

  const singleAfter = JSON.parse(readFileSync(singleMetaPath, "utf-8"));
  assert.equal(singleAfter.title, "単一ファイル改題");
  assert.deepEqual(singleAfter.tags, ["単一タグ", "追記タグ"]);
});
