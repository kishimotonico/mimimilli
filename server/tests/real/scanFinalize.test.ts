import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { THUMBNAIL_WIDTHS } from "@mimimilli/shared";
import type { CoverSnapshotInput } from "../../src/adapters/real/coverSnapshot.ts";
import { finalizeScan, LAST_SCAN_TIME_KEY } from "../../src/adapters/real/scanFinalize.ts";
import { captureLogs, recordMessage, scanRecords } from "../helpers/logCapture.ts";
import { makeSampleLibrary } from "../helpers/sampleLibrary.ts";
import { makeTestDirectory } from "../helpers/testDirectory.ts";
import { createTestRealAdapter } from "../helpers/realAdapter.ts";
import { configureRoot } from "../helpers/rootFolder.ts";
import { runScan } from "../helpers/scanLibrary.ts";

function work(
  id: string,
  overrides: Partial<CoverSnapshotInput["works"][number]> = {},
): CoverSnapshotInput["works"][number] {
  return {
    id,
    coverImage: null,
    coverWidth: null,
    coverHeight: null,
    sourceSize: null,
    sourceMtimeMs: null,
    ...overrides,
  };
}

function snapshotQuery(input: CoverSnapshotInput) {
  return { listCoverSnapshotInput: () => input };
}

function setupCacheDir(): string {
  const directory = makeTestDirectory("scan-finalize");
  return join(directory.path, "thumbnails");
}

function thumbnailName(workId: string, width: number, size: number, mtimeMs: number): string {
  return `${createHash("sha256").update(`${workId}\0${width}\0${size}\0${mtimeMs}`).digest("hex")}.webp`;
}

function recordingCatalog() {
  const scanStates = new Map<string, string | null>();
  return {
    scanStates,
    catalog: { setScanState: (key: string, value: string | null) => scanStates.set(key, value) },
  };
}

test("finalizeScan: サムネイルGC後に last_scan_time を記録する", async () => {
  const thumbnailCacheDir = setupCacheDir();
  const { scanStates, catalog } = recordingCatalog();

  await finalizeScan({
    query: snapshotQuery({ works: [], skipped: [] }),
    catalog,
    thumbnailCacheDir,
  });

  assert.ok(scanStates.get(LAST_SCAN_TIME_KEY));
});

test("finalizeScan: throwIfCancelled が呼ばれたら last_scan_time を記録しない", async () => {
  const thumbnailCacheDir = setupCacheDir();
  const { scanStates, catalog } = recordingCatalog();

  await assert.rejects(
    () =>
      finalizeScan({
        query: snapshotQuery({ works: [], skipped: [] }),
        catalog,
        thumbnailCacheDir,
        throwIfCancelled: () => {
          throw new Error("cancelled");
        },
      }),
    /cancelled/,
  );
  assert.equal(scanStates.size, 0);
});

test("finalizeScan: 作品0件でも既存キャッシュは削除されず、列の stat に対応するキャッシュは再スキャン後も残る", async () => {
  const thumbnailCacheDir = setupCacheDir();
  mkdirSync(thumbnailCacheDir, { recursive: true });
  const cachedFile = join(
    thumbnailCacheDir,
    thumbnailName("work-fixed", THUMBNAIL_WIDTHS[0], 1234, 5678.5),
  );
  writeFileSync(cachedFile, "cached");
  const { catalog } = recordingCatalog();

  await finalizeScan({
    query: snapshotQuery({ works: [], skipped: [] }),
    catalog,
    thumbnailCacheDir,
  });
  assert.ok(existsSync(cachedFile), "全件メタ不正相当（作品0件）のスキャン後もキャッシュが残る");

  await finalizeScan({
    query: snapshotQuery({
      works: [
        work("work-fixed", {
          coverImage: "cover.jpg",
          coverWidth: 100,
          coverHeight: 100,
          sourceSize: 1234,
          sourceMtimeMs: 5678.5,
        }),
      ],
      skipped: [],
    }),
    catalog,
    thumbnailCacheDir,
  });
  assert.ok(existsSync(cachedFile), "メタ修正後の再スキャン後も既存キャッシュが残る");
});

test("finalizeScan: 元ファイルが消えていても、列の stat と一致しないキャッシュだけが削除される", async () => {
  const thumbnailCacheDir = setupCacheDir();
  mkdirSync(thumbnailCacheDir, { recursive: true });
  const kept = join(thumbnailCacheDir, thumbnailName("work-a", THUMBNAIL_WIDTHS[0], 10, 20));
  const stale = join(thumbnailCacheDir, thumbnailName("work-a", THUMBNAIL_WIDTHS[0], 11, 20));
  writeFileSync(kept, "kept");
  writeFileSync(stale, "stale");

  await finalizeScan({
    query: snapshotQuery({
      works: [
        work("work-a", {
          coverImage: "gone.jpg",
          coverWidth: 100,
          coverHeight: 100,
          sourceSize: 10,
          sourceMtimeMs: 20,
        }),
      ],
      skipped: [],
    }),
    catalog: { setScanState: () => {} },
    thumbnailCacheDir,
  });

  assert.ok(existsSync(kept));
  assert.ok(!existsSync(stale));
});

test("finalizeScan: 読めずに外れた作品がある場合は削除されない", async () => {
  const thumbnailCacheDir = setupCacheDir();
  mkdirSync(thumbnailCacheDir, { recursive: true });
  const cachedFile = join(thumbnailCacheDir, "orphan.webp");
  writeFileSync(cachedFile, "orphan");

  await finalizeScan({
    query: snapshotQuery({
      works: [work("work-ok")],
      skipped: [{ workId: "work-bad", reason: "formatVersion missing" }],
    }),
    catalog: { setScanState: () => {} },
    thumbnailCacheDir,
  });

  assert.ok(existsSync(cachedFile));
});

test("finalizeScan: GCスキップ時も last_scan_time を更新する", async () => {
  const thumbnailCacheDir = setupCacheDir();
  const { scanStates, catalog } = recordingCatalog();

  await finalizeScan({
    query: snapshotQuery({ works: [], skipped: [] }),
    catalog,
    thumbnailCacheDir,
  });

  assert.ok(scanStates.has(LAST_SCAN_TIME_KEY));
});

test("finalizeScan: GCスキップ時に reason・件数・cacheDir を含む warn を出す", async () => {
  const thumbnailCacheDir = setupCacheDir();
  await captureLogs(async (records) => {
    await finalizeScan({
      query: snapshotQuery({
        works: [work("work-1")],
        skipped: [{ workId: "work-bad", reason: "invalid" }],
      }),
      catalog: { setScanState: () => {} },
      thumbnailCacheDir,
    });

    const warned = scanRecords(records).filter(
      (record) =>
        recordMessage(record) ===
        "スナップショットが不完全なためサムネイルキャッシュGCをスキップしました",
    );
    assert.equal(warned.length, 1);
    assert.equal(warned[0]!.level, "warning");
    assert.deepEqual(warned[0]!.properties.gaps, { "work-load-failed": 1 });
    assert.equal(warned[0]!.properties.workCount, 1);
    assert.equal(warned[0]!.properties.cacheDir, thumbnailCacheDir);
  });
});

test("finalizeScan: 作品あり・全作品カバーなしの場合はGCが実行される", async () => {
  const thumbnailCacheDir = setupCacheDir();
  mkdirSync(thumbnailCacheDir, { recursive: true });
  const orphan = join(thumbnailCacheDir, "orphan.webp");
  writeFileSync(orphan, "orphan");

  await finalizeScan({
    query: snapshotQuery({ works: [work("work-no-cover")], skipped: [] }),
    catalog: { setScanState: () => {} },
    thumbnailCacheDir,
  });

  assert.ok(!existsSync(orphan), "カバーなし作品のみでも孤児キャッシュは削除される");
});

test("finalizeScan: 寸法未計測カバーがある場合は削除されない", async () => {
  const thumbnailCacheDir = setupCacheDir();
  mkdirSync(thumbnailCacheDir, { recursive: true });
  const cachedFile = join(thumbnailCacheDir, "orphan.webp");
  writeFileSync(cachedFile, "orphan");

  await finalizeScan({
    query: snapshotQuery({
      works: [work("work-unmeasured", { coverImage: "cover.jpg" })],
      skipped: [],
    }),
    catalog: { setScanState: () => {} },
    thumbnailCacheDir,
  });

  assert.ok(existsSync(cachedFile));
});

test("finalizeScan: 寸法未計測カバーでGCスキップ時に unmeasured-covers warn を出す", async () => {
  const thumbnailCacheDir = setupCacheDir();
  await captureLogs(async (records) => {
    await finalizeScan({
      query: snapshotQuery({
        works: [work("work-unmeasured", { coverImage: "cover.jpg" }), work("work-ok")],
        skipped: [],
      }),
      catalog: { setScanState: () => {} },
      thumbnailCacheDir,
    });

    const warned = scanRecords(records).filter(
      (record) =>
        recordMessage(record) ===
        "スナップショットが不完全なためサムネイルキャッシュGCをスキップしました",
    );
    assert.equal(warned.length, 1);
    assert.deepEqual(warned[0]!.properties.gaps, { "cover-unmeasured": 1 });
    assert.equal(warned[0]!.properties.workCount, 2);
  });
});

test("finalizeScan: 寸法未計測カバーでGCスキップ時も last_scan_time を更新する", async () => {
  const thumbnailCacheDir = setupCacheDir();
  const { scanStates, catalog } = recordingCatalog();

  await finalizeScan({
    query: snapshotQuery({
      works: [work("work-unmeasured", { coverImage: "cover.jpg" })],
      skipped: [],
    }),
    catalog,
    thumbnailCacheDir,
  });

  assert.ok(scanStates.has(LAST_SCAN_TIME_KEY));
});

for (const kind of ["memory", "files"] as const) {
  test(`scan: DB種別 ${kind} でも同じ完了後処理（孤児サムネイルGC・生成中tmp保持・last_scan_time記録）を通る`, async () => {
    const library = makeSampleLibrary();
    const dataRoot = join(library.baseDir, "data");
    const thumbnailCacheDir = join(dataRoot, "thumbnails");
    const database =
      kind === "memory"
        ? ({ kind: "memory" } as const)
        : ({
            kind: "files",
            catalogPath: join(dataRoot, "db", "catalog.sqlite"),
            userPath: join(dataRoot, "db", "user.sqlite"),
          } as const);
    const adapter = library.own(createTestRealAdapter({ database, dataRoot, thumbnailCacheDir }));
    await configureRoot(adapter, library.root);
    mkdirSync(thumbnailCacheDir, { recursive: true });
    const orphan = join(thumbnailCacheDir, "orphan.webp");
    const writingTmp = join(thumbnailCacheDir, "inflight.webp.tmp-1-0");
    writeFileSync(orphan, "orphan");
    writeFileSync(writingTmp, "writing");

    await runScan(adapter);

    assert.equal(existsSync(orphan), false);
    assert.equal(existsSync(writingTmp), true);
    assert.notEqual((await adapter.getSettings()).lastScanTime, null);
  });
}
