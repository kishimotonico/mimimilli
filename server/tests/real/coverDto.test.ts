import assert from "node:assert/strict";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { libraryGroupsResponseSchema, type WorksPage } from "@mimimilli/shared";
import { createApp } from "../helpers/testApp.ts";
import { createTestRealAdapter } from "../helpers/realAdapter.ts";
import { makeSampleLibrary } from "../helpers/sampleLibrary.ts";
import { scanAndRegisterCandidates } from "../helpers/scanLibrary.ts";
import { configureRoot } from "../helpers/rootFolder.ts";
import { groupsPost, worksPost } from "../helpers/libraryApi.ts";

/** RJ900002 の作品情報ファイルが cover.jpg を指すが、ファイルは無い（欠損）。RJ900001 は実体あり */
async function setupMissingCoverListQuery() {
  const lib = makeSampleLibrary();
  const metaPath = join(lib.root, "dlsite", "RJ900002_既存メタ", "mimimilli.json");
  const meta = JSON.parse(readFileSync(metaPath, "utf8")) as Record<string, unknown>;
  writeFileSync(metaPath, JSON.stringify({ ...meta, coverImage: "cover.jpg" }));

  const adapter = lib.own(createTestRealAdapter({ database: { kind: "memory" } }));
  const app = createApp(adapter, { timeZone: "UTC" });
  await configureRoot(adapter, lib.root);
  await scanAndRegisterCandidates(adapter);

  const page = (await (
    await app.request(...worksPost({ sort: "added-desc" }))
  ).json()) as WorksPage;
  const present = page.items.find((item) => item.title.includes("RJ900001"));
  assert.ok(present);
  return { app, missingId: lib.existingWorkId, presentId: present.id };
}

test("real: カバー実体欠損作品を含む一覧は成功し cover は null", async () => {
  const { app, missingId, presentId } = await setupMissingCoverListQuery();

  const res = await app.request(...worksPost({ sort: "added-desc" }));
  assert.equal(res.status, 200);
  const page = (await res.json()) as WorksPage;
  assert.equal(page.items.find((entry) => entry.id === missingId)?.cover, null);
  assert.ok(page.items.find((entry) => entry.id === presentId)?.cover);
});

test("real: スキャン後にカバー実体を消しても、一覧・詳細・値一覧の cover はスキャンまで保存値のまま", async () => {
  const lib = makeSampleLibrary();
  const adapter = lib.own(createTestRealAdapter({ database: { kind: "memory" } }));
  const app = createApp(adapter, { timeZone: "UTC" });
  await configureRoot(adapter, lib.root);
  await scanAndRegisterCandidates(adapter);
  const listCovers = async () => {
    const page = (await (
      await app.request(...worksPost({ sort: "added-desc" }))
    ).json()) as WorksPage;
    return page.items.find((item) => item.title.includes("RJ900001"))!;
  };
  const before = await listCovers();
  assert.ok(before.cover);

  rmSync(join(lib.root, "dlsite", "RJ900001_テスト作品", "cover.jpg"));

  assert.deepEqual((await listCovers()).cover, before.cover);
  assert.deepEqual((await adapter.getWork(before.id))?.cover, before.cover);
  const groups = libraryGroupsResponseSchema.parse(
    await (await app.request(...groupsPost({ groupBy: { kind: "addedYear" } }))).json(),
  ).items;
  assert.equal(
    groups.flatMap((group) => group.covers).find((cover) => cover.workId === before.id)?.version,
    before.cover.version,
  );
});

test("real: カバー実体欠損作品は値一覧の covers から除外される", async () => {
  const { app, missingId, presentId } = await setupMissingCoverListQuery();

  const res = await app.request(...groupsPost({ groupBy: { kind: "addedYear" } }));
  assert.equal(res.status, 200);
  const items = libraryGroupsResponseSchema.parse(await res.json()).items;
  const year = items.find((item) => item.value === String(new Date().getFullYear()));
  assert.ok(year);
  assert.equal(year.count, 2);
  assert.equal(year.covers.length, 1);
  assert.equal(year.covers[0]?.workId, presentId);
  assert.equal(typeof year.covers[0]?.version, "string");
  assert.equal((year.covers[0]?.version.length ?? 0) > 0, true);
  assert.equal(
    year.covers.some((cover) => cover.workId === missingId),
    false,
  );
});
