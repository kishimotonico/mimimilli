import assert from "node:assert/strict";
import { stat } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import sharp from "sharp";
import { createApp } from "./helpers/testApp.ts";
import { createFixtureAdapter } from "../src/adapters/fixture/index.ts";
import { deriveCoverVersion } from "../src/adapter/media.ts";
import type { WorksPage } from "@mimimilli/shared";
import { createTestRealAdapter } from "./helpers/realAdapter.ts";
import { runScan, scanAndRegisterCandidates } from "./helpers/scanLibrary.ts";
import { makeSampleLibrary, writeSampleCover } from "./helpers/sampleLibrary.ts";
import { configureRoot } from "./helpers/rootFolder.ts";
import { applyFetchedDlsite, fetchDlsiteForWork } from "./helpers/dlsiteApply.ts";
import { worksPost } from "./helpers/libraryApi.ts";

test("fixture: measured cover DTO に version が付き、同一内容なら安定する", async () => {
  const adapter = createFixtureAdapter();
  const first = await adapter.getWork("RJ501001");
  const second = await adapter.getWork("RJ501001");
  assert.ok(first?.cover);
  assert.ok(second?.cover);
  assert.equal(typeof first.cover.version, "string");
  assert.equal(first.cover.version.length > 0, true);
  assert.equal(first.cover.version, second.cover.version);
});

test("fixture: カバー内容が変わると version が変わる", async () => {
  const adapter = createFixtureAdapter();
  const before = await adapter.getWork("RJ501001");
  assert.ok(before?.cover);
  const previousVersion = before.cover.version;

  const fetched = await fetchDlsiteForWork(adapter, "RJ501001", "RJ501001");
  await applyFetchedDlsite(adapter, "RJ501001", fetched, { title: true, cover: true });

  const after = await adapter.getWork("RJ501001");
  assert.ok(after?.cover);
  assert.notEqual(after.cover.version, previousVersion);
});

async function setupReplacedCover() {
  const lib = makeSampleLibrary();
  const coverPath = join(lib.root, "dlsite", "RJ900001_テスト作品", "cover.jpg");
  await sharp({
    create: { width: 120, height: 120, channels: 3, background: { r: 10, g: 20, b: 30 } },
  })
    .jpeg()
    .toFile(coverPath);

  const adapter = lib.own(
    createTestRealAdapter({
      database: { kind: "memory" },
      thumbnailCacheDir: join(lib.baseDir, "cache"),
    }),
  );
  const app = createApp(adapter, { timeZone: "UTC" });
  await configureRoot(adapter, lib.root);
  await scanAndRegisterCandidates(adapter);

  const works = (await (
    await app.request(...worksPost({ sort: "added-desc" }))
  ).json()) as WorksPage;
  const work = works.items.find((item) => item.title.includes("RJ900001"));
  assert.ok(work?.cover);
  const descriptorBefore = await adapter.describeCover(work.id);
  assert.ok(descriptorBefore);

  await sharp({
    create: { width: 120, height: 120, channels: 3, background: { r: 200, g: 50, b: 10 } },
  })
    .jpeg()
    .toFile(coverPath);

  return { adapter, coverPath, work, versionBefore: work.cover.version, descriptorBefore };
}

test("real: カバーファイルを差し替えただけでは version は変わらず、describeCover ETag は変わる", async () => {
  const { adapter, work, versionBefore, descriptorBefore } = await setupReplacedCover();

  const refreshed = await adapter.getWork(work.id);
  assert.ok(refreshed?.cover);
  const descriptorAfter = await adapter.describeCover(work.id);
  assert.ok(descriptorAfter);

  assert.equal(refreshed.cover.version, versionBefore);
  assert.notEqual(descriptorAfter.etag, descriptorBefore.etag);
});

test("real: カバーファイルを差し替えて作品を読み直すと、その場で version が追従する", async () => {
  const { adapter, coverPath, work, versionBefore } = await setupReplacedCover();

  assert.equal(await adapter.reloadWork(work.id), true);

  const refreshed = await adapter.getWork(work.id);
  assert.ok(refreshed?.cover);
  assert.notEqual(refreshed.cover.version, versionBefore);
  const coverStat = await stat(coverPath);
  assert.equal(
    refreshed.cover.version,
    deriveCoverVersion(work.id, undefined, { size: coverStat.size, mtimeMs: coverStat.mtimeMs }),
  );
});

test("real: カバーファイルを差し替えて増分スキャンしても version が追従する", async () => {
  const { adapter, coverPath, work, versionBefore } = await setupReplacedCover();

  await runScan(adapter);

  const refreshed = await adapter.getWork(work.id);
  assert.ok(refreshed?.cover);
  assert.notEqual(refreshed.cover.version, versionBefore);
  const coverStat = await stat(coverPath);
  assert.equal(
    refreshed.cover.version,
    deriveCoverVersion(work.id, undefined, { size: coverStat.size, mtimeMs: coverStat.mtimeMs }),
  );
});

test("real: カバーファイルを差し替えてスキャンすると version が元ファイルの stat に追従する", async () => {
  const { adapter, coverPath, work, versionBefore } = await setupReplacedCover();

  await runScan(adapter, { full: true });

  const refreshed = await adapter.getWork(work.id);
  assert.ok(refreshed?.cover);
  assert.notEqual(refreshed.cover.version, versionBefore);
  const coverStat = await stat(coverPath);
  assert.equal(
    refreshed.cover.version,
    deriveCoverVersion(work.id, undefined, { size: coverStat.size, mtimeMs: coverStat.mtimeMs }),
  );
});

async function setupRealCoverRoute() {
  const lib = makeSampleLibrary();
  const coverPath = join(lib.root, "dlsite", "RJ900001_テスト作品", "cover.jpg");
  writeSampleCover(coverPath);
  const adapter = lib.own(
    createTestRealAdapter({
      database: { kind: "memory" },
      thumbnailCacheDir: join(lib.baseDir, "cache"),
    }),
  );
  const app = createApp(adapter, { timeZone: "UTC" });
  await configureRoot(adapter, lib.root);
  await scanAndRegisterCandidates(adapter);
  const works = (await (
    await app.request(...worksPost({ sort: "added-desc" }))
  ).json()) as WorksPage;
  const work = works.items.find((item) => item.title.includes("RJ900001"));
  assert.ok(work?.cover);
  return { app, adapter, work };
}

test("real: v付きカバーは immutable Cache-Control、v無しは must-revalidate", async () => {
  const { app, work } = await setupRealCoverRoute();
  const version = work.cover!.version;

  const immutable = await app.request(`/api/media/cover/${work.id}?v=${version}`);
  assert.equal(immutable.status, 200);
  assert.equal(immutable.headers.get("cache-control"), "private, max-age=31536000, immutable");

  const revalidate = await app.request(`/api/media/cover/${work.id}`);
  assert.equal(revalidate.status, 200);
  assert.equal(revalidate.headers.get("cache-control"), "private, max-age=0, must-revalidate");
});

test("real: v無しは ETag 一致で 304、v付きは 304 にしない", async () => {
  const { app, adapter, work } = await setupRealCoverRoute();
  const version = work.cover!.version;
  const descriptor = await adapter.describeCover(work.id);
  assert.ok(descriptor);

  const withoutVersion = await app.request(`/api/media/cover/${work.id}`, {
    headers: { "If-None-Match": descriptor.etag },
  });
  assert.equal(withoutVersion.status, 304);

  const withVersion = await app.request(`/api/media/cover/${work.id}?v=${version}`, {
    headers: { "If-None-Match": descriptor.etag },
  });
  assert.equal(withVersion.status, 200);
  assert.equal(withVersion.headers.get("cache-control"), "private, max-age=31536000, immutable");
});

test("fixture: v付きカバーは immutable Cache-Control、v無しは must-revalidate", async () => {
  const app = createApp(createFixtureAdapter(), { timeZone: "UTC" });
  const work = await createFixtureAdapter().getWork("RJ501001");
  assert.ok(work?.cover);
  const version = work.cover.version;

  const immutable = await app.request(`/api/media/cover/RJ501001?v=${version}`);
  assert.equal(immutable.status, 200);
  assert.equal(immutable.headers.get("cache-control"), "private, max-age=31536000, immutable");

  const revalidate = await app.request("/api/media/cover/RJ501001");
  assert.equal(revalidate.status, 200);
  assert.equal(revalidate.headers.get("cache-control"), "private, max-age=0, must-revalidate");
});
