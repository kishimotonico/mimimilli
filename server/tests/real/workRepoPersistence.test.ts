import assert from "node:assert/strict";
import { test } from "node:test";
import { eq } from "drizzle-orm";
import type { WorkRecord } from "@mimimilli/shared";
import { openDb } from "../../src/adapters/real/db.ts";
import { playlists, works, tags } from "../../src/adapters/real/catalogSchema.ts";
import { refreshIntegrity } from "../../src/adapters/real/catalogIntegrity.ts";
import { PersistentDataError } from "../../src/adapters/real/workRowMapping.ts";
import {
  upsertTestWork,
  makeWork,
  resolvedDuration,
  createWorkRepos,
  getTestWork,
} from "../helpers/workTestUtils.ts";
import { nts } from "../helpers/tag.ts";
import { makeTestScope } from "../helpers/testDirectory.ts";

function sampleWork(
  id: string,
  playlistId = crypto.randomUUID(),
  trackId = crypto.randomUUID(),
): WorkRecord {
  return makeWork({
    id,
    title: "永続データ検証用",
    defaultPlaylistId: playlistId,
    playlists: [
      {
        id: playlistId,
        name: "default",
        tracks: [
          {
            id: trackId,
            title: "track",
            file: "track.wav",
            ...resolvedDuration(60),
          },
        ],
      },
    ],
  });
}

function assertPersistentDataErrorAsync(
  action: () => Promise<unknown>,
  expectedMessage: RegExp,
): Promise<void> {
  return assert.rejects(action, (error: unknown) => {
    assert.ok(error instanceof PersistentDataError);
    assert.match(error.message, expectedMessage);
    return true;
  });
}

test("works.status が不正なら listSummaries は当該作品を隔離して続行する", (t) => {
  const scope = makeTestScope();
  t.after(scope.cleanup);
  const db = scope.own(openDb({ kind: "memory" }));
  const { query, catalog, user } = createWorkRepos(db);
  const good = sampleWork("work-good-status");
  const bad = sampleWork("work-bad-status");
  upsertTestWork(catalog, user, good);
  upsertTestWork(catalog, user, bad);
  db.catalog.update(works).set({ status: "unknown" }).where(eq(works.id, bad.id)).run();

  const result = query.listSummaries();
  assert.equal(result.summaries.length, 1);
  assert.equal(result.summaries[0]!.id, good.id);
  assert.equal(result.skipped.length, 1);
  assert.equal(result.skipped[0]!.workId, bad.id);
  assert.match(result.skipped[0]!.reason, /status:/);
});

test("works.status が不正なら queryWorks は当該作品を隔離して続行する", (t) => {
  const scope = makeTestScope();
  t.after(scope.cleanup);
  const db = scope.own(openDb({ kind: "memory" }));
  const { query, catalog, user } = createWorkRepos(db);
  const good = sampleWork("work-good-query");
  const bad = sampleWork("work-bad-query");
  upsertTestWork(catalog, user, good);
  upsertTestWork(catalog, user, bad);
  db.catalog.update(works).set({ status: "unknown" }).where(eq(works.id, bad.id)).run();
  refreshIntegrity(db);

  const page = query.queryWorksByCondition(
    { condition: { type: "and", children: [] }, sort: "id-asc", page: 1, limit: 200 },
    "/library",
    { now: Date.now(), timeZone: "UTC" },
  );
  assert.equal(page.items.length, 1);
  assert.equal(page.items[0]!.id, good.id);
  assert.equal(page.total, 1);
  assert.deepEqual(
    query.listDataIntegritySkips().map((skip) => skip.workId),
    [bad.id],
  );
});

test("defaultPlaylistが関係表にない場合はgetWorkが不正データとして扱う", async (t) => {
  const scope = makeTestScope();
  t.after(scope.cleanup);
  const db = scope.own(openDb({ kind: "memory" }));
  const { catalog, user } = createWorkRepos(db);
  const work = sampleWork("work-bad-playlists");
  upsertTestWork(catalog, user, work);
  db.catalog.delete(playlists).where(eq(playlists.workId, work.id)).run();

  await assertPersistentDataErrorAsync(
    () => getTestWork(db, work.id),
    /works レコード "work-bad-playlists".*playlists に/,
  );
});

test("root の配下にない作品の行は、getWork が不正データとして扱う", async (t) => {
  const scope = makeTestScope();
  t.after(scope.cleanup);
  const db = scope.own(openDb({ kind: "memory" }));
  const { catalog, user } = createWorkRepos(db);
  const work = sampleWork("work-outside-root");
  upsertTestWork(catalog, user, work);

  await assertPersistentDataErrorAsync(
    () => getTestWork(db, work.id, "/another-root"),
    /works レコード "work-outside-root".*physical_path/,
  );
});

test("PlaylistとTrackのIDはWorkごとに同じ値を使える", async (t) => {
  const scope = makeTestScope();
  t.after(scope.cleanup);
  const db = scope.own(openDb({ kind: "memory" }));
  const { catalog, user } = createWorkRepos(db);
  const playlistId = crypto.randomUUID();
  const trackId = crypto.randomUUID();
  const first = sampleWork("work-local-id-a", playlistId, trackId);
  const second = sampleWork("work-local-id-b", playlistId, trackId);
  upsertTestWork(catalog, user, first);
  upsertTestWork(catalog, user, second);

  assert.equal((await getTestWork(db, first.id))?.playlists[0]?.tracks[0]?.id, trackId);
  assert.equal((await getTestWork(db, second.id))?.playlists[0]?.tracks[0]?.id, trackId);
});

test("tags.name が正規化されていなければ listSummaries は当該作品を隔離して続行する", (t) => {
  const scope = makeTestScope();
  t.after(scope.cleanup);
  const db = scope.own(openDb({ kind: "memory" }));
  const { query, catalog, user } = createWorkRepos(db);
  const good = sampleWork("work-good-tags");
  const bad = { ...sampleWork("work-bad-tags"), tags: nts(["cv/正常"]) };
  upsertTestWork(catalog, user, good);
  upsertTestWork(catalog, user, bad);
  db.catalog.update(tags).set({ name: " CV/壊れ " }).where(eq(tags.name, "cv/正常")).run();

  const result = query.listSummaries();
  assert.equal(result.summaries.length, 1);
  assert.equal(result.summaries[0]!.id, good.id);
  assert.equal(result.skipped.length, 1);
  assert.equal(result.skipped[0]!.workId, bad.id);
  assert.match(result.skipped[0]!.reason, /タグが正規化されていません/);
});

test("works.meta_path がメタファイル名でなければ、一覧と listSummaries は当該作品を隔離して続行する", (t) => {
  const scope = makeTestScope();
  t.after(scope.cleanup);
  const db = scope.own(openDb({ kind: "memory" }));
  const { query, catalog, user } = createWorkRepos(db);
  const good = sampleWork("work-good-meta-path");
  const bad = sampleWork("work-bad-meta-path");
  upsertTestWork(catalog, user, good);
  upsertTestWork(catalog, user, bad);
  db.catalog
    .update(works)
    .set({ metaPath: "/library/broken/not-a-meta.txt" })
    .where(eq(works.id, bad.id))
    .run();

  const result = query.listSummaries();
  assert.deepEqual(
    result.summaries.map((summary) => summary.id),
    [good.id],
  );
  assert.equal(result.skipped[0]?.workId, bad.id);
  assert.match(result.skipped[0]!.reason, /metaPath/);

  const page = query.queryWorksByCondition(
    { condition: { type: "and", children: [] }, sort: "id-asc", page: 1, limit: 200 },
    "/library",
    { now: Date.now(), timeZone: "UTC" },
  );
  assert.deepEqual(
    page.items.map((item) => item.id),
    [good.id],
  );
});
