import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { stat } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { THUMBNAIL_WIDTHS } from "@mimimilli/shared";
import type { WorkSummary } from "@mimimilli/shared";
import sharp from "sharp";
import { finalizeScan, LAST_SCAN_TIME_KEY } from "../../src/adapters/real/scanFinalize.ts";
import { captureLogs, recordMessage, scanRecords } from "../helpers/logCapture.ts";
import { makeSampleLibrary } from "../helpers/sampleLibrary.ts";
import { makeTestDirectory } from "../helpers/testDirectory.ts";
import { createTestRealAdapter } from "../helpers/realAdapter.ts";
import { configureRoot } from "../helpers/rootFolder.ts";
import { folderSummariesResult } from "../helpers/workTestUtils.ts";
import { runScan } from "../helpers/scanLibrary.ts";

function makeSummary(
  overrides: Partial<WorkSummary> & Pick<WorkSummary, "id" | "physicalPath">,
): WorkSummary {
  return {
    title: overrides.title ?? `作品 ${overrides.id}`,
    cover: overrides.cover ?? null,
    status: overrides.status ?? "ok",
    placementKind: overrides.placementKind ?? "folder",
    totalDurationSec: overrides.totalDurationSec ?? 60,
    addedAt: overrides.addedAt ?? "2026-07-19T00:00:00.000Z",
    errorMessage: overrides.errorMessage ?? null,
    urls: overrides.urls ?? [],
    tags: overrides.tags ?? [],
    trackCount: overrides.trackCount ?? 1,
    bookmarked: overrides.bookmarked ?? false,
    lastPlayedAt: overrides.lastPlayedAt ?? null,
    dlsite: overrides.dlsite ?? {
      rjCode: null,
      status: "none",
      lastAttemptAt: null,
      error: null,
      errorKind: null,
      appliedTags: [],
    },
    ...overrides,
  };
}

function setupCacheDir(t: { after: (fn: () => void) => void }): string {
  const directory = makeTestDirectory("scan-finalize");
  t.after(directory.cleanup);
  return join(directory.path, "thumbnails");
}

test("finalizeScan: サムネイルGC後に last_scan_time を記録する", async (t) => {
  const thumbnailCacheDir = setupCacheDir(t);

  const scanStates = new Map<string, string | null>();
  const catalog = {
    setScanState: (key: string, value: string | null) => scanStates.set(key, value),
  };
  const query = {
    listSummaries: () =>
      folderSummariesResult({
        summaries: [],
        skipped: [],
        unmeasuredCovers: [],
      }),
  };

  await finalizeScan({
    query,
    catalog,
    thumbnailCacheDir,
  });

  assert.ok(scanStates.has(LAST_SCAN_TIME_KEY));
  assert.ok(scanStates.get(LAST_SCAN_TIME_KEY));
});

test("finalizeScan: throwIfCancelled が呼ばれたら last_scan_time を記録しない", async (t) => {
  const thumbnailCacheDir = setupCacheDir(t);

  const scanStates = new Map<string, string | null>();
  const catalog = {
    setScanState: (key: string, value: string | null) => scanStates.set(key, value),
  };
  const query = {
    listSummaries: () =>
      folderSummariesResult({
        summaries: [],
        skipped: [],
        unmeasuredCovers: [],
      }),
  };

  await assert.rejects(
    () =>
      finalizeScan({
        query,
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

test("finalizeScan: 作品0件でも既存キャッシュは削除されず、メタ修正後の再スキャン後も残る", async (t) => {
  const thumbnailCacheDir = setupCacheDir(t);
  const workDirectory = makeTestDirectory("scan-finalize-work");
  t.after(workDirectory.cleanup);
  const workDir = workDirectory.path;
  const coverPath = join(workDir, "cover.jpg");
  await sharp({
    create: { width: 100, height: 100, channels: 3, background: { r: 1, g: 2, b: 3 } },
  })
    .jpeg()
    .toFile(coverPath);

  mkdirSync(thumbnailCacheDir, { recursive: true });
  const { size, mtimeMs } = await stat(coverPath);
  const validName = `${createHash("sha256")
    .update(`work-fixed\0${THUMBNAIL_WIDTHS[0]}\0${size}\0${mtimeMs}`)
    .digest("hex")}.webp`;
  const cachedFile = join(thumbnailCacheDir, validName);
  writeFileSync(cachedFile, "cached");

  const scanStates = new Map<string, string | null>();
  const catalog = {
    setScanState: (key: string, value: string | null) => scanStates.set(key, value),
  };

  await finalizeScan({
    query: {
      listSummaries: () =>
        folderSummariesResult({ summaries: [], skipped: [], unmeasuredCovers: [] }),
    },
    catalog,
    thumbnailCacheDir,
  });
  assert.ok(existsSync(cachedFile), "全件メタ不正相当（作品0件）のスキャン後もキャッシュが残る");

  await finalizeScan({
    query: {
      listSummaries: () =>
        folderSummariesResult({
          summaries: [
            makeSummary({
              id: "work-fixed",
              physicalPath: workDir,
              cover: {
                image: "cover.jpg",
                dimensions: { width: 100, height: 100 },
                version: "cover",
              },
            }),
          ],
          skipped: [],
          unmeasuredCovers: [],
        }),
    },
    catalog,
    thumbnailCacheDir,
  });
  assert.ok(existsSync(cachedFile), "メタ修正後の再スキャン後も既存キャッシュが残る");
});

test("finalizeScan: listSummaries の skipped がある場合は削除されない", async (t) => {
  const thumbnailCacheDir = setupCacheDir(t);
  mkdirSync(thumbnailCacheDir, { recursive: true });
  const cachedFile = join(thumbnailCacheDir, "orphan.webp");
  writeFileSync(cachedFile, "orphan");

  const workDirectory = makeTestDirectory("scan-finalize-work");
  t.after(workDirectory.cleanup);
  const workDir = workDirectory.path;

  await finalizeScan({
    query: {
      listSummaries: () =>
        folderSummariesResult({
          summaries: [makeSummary({ id: "work-ok", physicalPath: workDir })],
          skipped: [{ workId: "work-bad", reason: "formatVersion missing" }],
          unmeasuredCovers: [],
        }),
    },
    catalog: { setScanState: () => {} },
    thumbnailCacheDir,
  });

  assert.ok(existsSync(cachedFile));
});

test("finalizeScan: resolveWithin 失敗がある場合は削除されない", async (t) => {
  const thumbnailCacheDir = setupCacheDir(t);
  mkdirSync(thumbnailCacheDir, { recursive: true });
  const cachedFile = join(thumbnailCacheDir, "orphan.webp");
  writeFileSync(cachedFile, "orphan");

  const workDirectory = makeTestDirectory("scan-finalize-work");
  t.after(workDirectory.cleanup);
  const workDir = workDirectory.path;

  await finalizeScan({
    query: {
      listSummaries: () =>
        folderSummariesResult({
          summaries: [
            makeSummary({
              id: "work-missing-cover",
              physicalPath: workDir,
              cover: {
                image: "missing-cover.jpg",
                dimensions: { width: 100, height: 100 },
                version: "missing",
              },
            }),
          ],
          skipped: [],
          unmeasuredCovers: [],
        }),
    },
    catalog: { setScanState: () => {} },
    thumbnailCacheDir,
  });

  assert.ok(existsSync(cachedFile));
});

test("finalizeScan: GCスキップ時も last_scan_time を更新する", async (t) => {
  const thumbnailCacheDir = setupCacheDir(t);
  const scanStates = new Map<string, string | null>();
  const catalog = {
    setScanState: (key: string, value: string | null) => scanStates.set(key, value),
  };

  await finalizeScan({
    query: {
      listSummaries: () =>
        folderSummariesResult({ summaries: [], skipped: [], unmeasuredCovers: [] }),
    },
    catalog,
    thumbnailCacheDir,
  });

  assert.ok(scanStates.has(LAST_SCAN_TIME_KEY));
});

test("finalizeScan: GCスキップ時に reason・件数・cacheDir を含む warn を出す", async (t) => {
  const thumbnailCacheDir = setupCacheDir(t);
  const workDirectory = makeTestDirectory("scan-finalize-work-warn");
  t.after(workDirectory.cleanup);
  const workDir = workDirectory.path;
  await captureLogs(async (records) => {
    await finalizeScan({
      query: {
        listSummaries: () =>
          folderSummariesResult({
            summaries: [makeSummary({ id: "work-1", physicalPath: workDir })],
            skipped: [{ workId: "work-bad", reason: "invalid" }],
            unmeasuredCovers: [],
          }),
      },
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

test("finalizeScan: 作品あり・全作品カバーなしの場合はGCが実行される", async (t) => {
  const thumbnailCacheDir = setupCacheDir(t);
  mkdirSync(thumbnailCacheDir, { recursive: true });
  const orphan = join(thumbnailCacheDir, "orphan.webp");
  writeFileSync(orphan, "orphan");

  const workDirectory = makeTestDirectory("scan-finalize-work");
  t.after(workDirectory.cleanup);
  const workDir = workDirectory.path;

  await finalizeScan({
    query: {
      listSummaries: () =>
        folderSummariesResult({
          summaries: [makeSummary({ id: "work-no-cover", physicalPath: workDir, cover: null })],
          skipped: [],
          unmeasuredCovers: [],
        }),
    },
    catalog: { setScanState: () => {} },
    thumbnailCacheDir,
  });

  assert.ok(!existsSync(orphan), "カバーなし作品のみでも孤児キャッシュは削除される");
});

test("finalizeScan: 寸法未計測カバーがある場合は削除されない", async (t) => {
  const thumbnailCacheDir = setupCacheDir(t);
  mkdirSync(thumbnailCacheDir, { recursive: true });
  const cachedFile = join(thumbnailCacheDir, "orphan.webp");
  writeFileSync(cachedFile, "orphan");

  const workDirectory = makeTestDirectory("scan-finalize-work");
  t.after(workDirectory.cleanup);
  const workDir = workDirectory.path;

  await finalizeScan({
    query: {
      listSummaries: () =>
        folderSummariesResult({
          summaries: [makeSummary({ id: "work-unmeasured", physicalPath: workDir, cover: null })],
          skipped: [],
          unmeasuredCovers: ["work-unmeasured"],
        }),
    },
    catalog: { setScanState: () => {} },
    thumbnailCacheDir,
  });

  assert.ok(existsSync(cachedFile));
});

test("finalizeScan: 寸法未計測カバーでGCスキップ時に unmeasured-covers warn を出す", async (t) => {
  const thumbnailCacheDir = setupCacheDir(t);
  const workDirectory = makeTestDirectory("scan-finalize-unmeasured-warn");
  t.after(workDirectory.cleanup);
  const workDir = workDirectory.path;
  await captureLogs(async (records) => {
    await finalizeScan({
      query: {
        listSummaries: () =>
          folderSummariesResult({
            summaries: [
              makeSummary({ id: "work-unmeasured", physicalPath: workDir, cover: null }),
              makeSummary({ id: "work-ok", physicalPath: workDir, cover: null }),
            ],
            skipped: [],
            unmeasuredCovers: ["work-unmeasured"],
          }),
      },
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

test("finalizeScan: 寸法未計測カバーでGCスキップ時も last_scan_time を更新する", async (t) => {
  const thumbnailCacheDir = setupCacheDir(t);
  const scanStates = new Map<string, string | null>();
  const catalog = {
    setScanState: (key: string, value: string | null) => scanStates.set(key, value),
  };
  const workDirectory = makeTestDirectory("scan-finalize-work");
  t.after(workDirectory.cleanup);
  const workDir = workDirectory.path;

  await finalizeScan({
    query: {
      listSummaries: () =>
        folderSummariesResult({
          summaries: [makeSummary({ id: "work-unmeasured", physicalPath: workDir, cover: null })],
          skipped: [],
          unmeasuredCovers: ["work-unmeasured"],
        }),
    },
    catalog,
    thumbnailCacheDir,
  });

  assert.ok(scanStates.has(LAST_SCAN_TIME_KEY));
});

test("finalizeScan: カバーを通常ファイルに解決できない場合は削除されない", async (t) => {
  const thumbnailCacheDir = setupCacheDir(t);
  mkdirSync(thumbnailCacheDir, { recursive: true });
  const cachedFile = join(thumbnailCacheDir, "orphan.webp");
  writeFileSync(cachedFile, "orphan");

  const workDirectory = makeTestDirectory("scan-finalize-work");
  t.after(workDirectory.cleanup);
  const workDir = workDirectory.path;
  const coverPath = join(workDir, "cover.jpg");
  mkdirSync(coverPath);

  await finalizeScan({
    query: {
      listSummaries: () =>
        folderSummariesResult({
          summaries: [
            makeSummary({
              id: "work-unresolved-cover",
              physicalPath: workDir,
              cover: {
                image: "cover.jpg",
                dimensions: { width: 100, height: 100 },
                version: "cover",
              },
            }),
          ],
          skipped: [],
          unmeasuredCovers: [],
        }),
    },
    catalog: { setScanState: () => {} },
    thumbnailCacheDir,
  });

  assert.ok(existsSync(cachedFile));
});

for (const kind of ["memory", "files"] as const) {
  test(`scan: DB種別 ${kind} でも同じ完了後処理（孤児サムネイルGC・生成中tmp保持・last_scan_time記録）を通る`, async (t) => {
    const library = makeSampleLibrary();
    t.after(library.cleanup);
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
