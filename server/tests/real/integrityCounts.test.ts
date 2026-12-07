// 保存値が読めない作品（integrity_error）は、一覧・件数・統計・work-ids・値一覧・行方不明の数が同じ集合から外れる。
import assert from "node:assert/strict";
import { test } from "node:test";
import { eq } from "drizzle-orm";
import { openDb } from "../../src/adapters/real/db.ts";
import { works } from "../../src/adapters/real/catalogSchema.ts";
import { refreshIntegrity } from "../../src/adapters/real/catalogIntegrity.ts";
import { createWorkRepos, makeWork, upsertTestWork } from "../helpers/workTestUtils.ts";
import { makeTestScope } from "../helpers/testDirectory.ts";
import { nts } from "../helpers/tag.ts";

const all = { type: "and" as const, children: [] };
const ctx = { now: Date.now(), timeZone: "UTC" };

function seed() {
  const scope = makeTestScope();
  const db = scope.own(openDb({ kind: "memory" }));
  const { query, catalog, user } = createWorkRepos(db);
  const cover = (id: string) => ({
    image: "cover.jpg",
    dimensions: { width: 6, height: 4 },
    version: `v-${id}`,
  });
  for (const id of ["work-a", "work-b", "work-bad"]) {
    upsertTestWork(
      catalog,
      user,
      makeWork({
        id,
        cover: cover(id),
        coverKind: "measured",
        coverImage: "cover.jpg",
        tags: nts(["cv/正常"]),
        totalDurationSec: 100,
        addedAt: `2026-07-19T00:00:0${id.length % 10}.000Z`,
      }),
    );
  }
  db.catalog.update(works).set({ status: "unknown" }).where(eq(works.id, "work-bad")).run();
  refreshIntegrity(db);
  return { scope, db, query };
}

test("不整合の作品を、total・統計・一覧の行・work-ids・値一覧・件数が同じ集合から外す", (t) => {
  const { scope, query } = seed();
  t.after(scope.cleanup);

  for (const sort of ["id-asc", "random"] as const) {
    const request = { condition: all, sort, seed: 7 };
    const page = query.queryWorksByCondition({ ...request, page: 1, limit: 200 }, "/library", ctx);
    assert.equal(page.total, 2);
    assert.equal(page.items.length, 2);
    assert.equal(page.stats.durationSec, 200);

    const ids = query.queryWorkIdsByCondition(request, "/library", ctx);
    assert.deepEqual(
      ids.ids,
      page.items.map((item) => item.id),
    );
    assert.equal(ids.ids.includes("work-bad"), false);
  }

  const groups = query.groupWorksByCondition(
    { condition: all, groupBy: { kind: "tag" }, groupSort: "count-desc" },
    ctx,
  );
  const tag = groups.find((group) => group.value === "cv/正常");
  assert.equal(tag?.count, 2);
  assert.equal(
    tag?.covers.some((cover) => cover.workId === "work-bad"),
    false,
  );
  assert.deepEqual(query.countByConditions([all], ctx), [2]);
  assert.deepEqual(query.listWorkTagSets(), [{ tags: ["cv/正常"] }, { tags: ["cv/正常"] }]);
  assert.deepEqual(
    query.listCoverSnapshotInput().works.map((work) => work.id),
    ["work-a", "work-b"],
  );
  assert.deepEqual(
    query.listDataIntegritySkips().map((skip) => skip.workId),
    ["work-bad"],
  );
});

test("投影を書き直して読めるようになった作品は、同じ集合へ戻る", (t) => {
  const { scope, db, query } = seed();
  t.after(scope.cleanup);

  db.catalog.update(works).set({ status: "ok" }).where(eq(works.id, "work-bad")).run();
  refreshIntegrity(db, ["work-bad"]);

  const page = query.queryWorksByCondition(
    { condition: all, sort: "id-asc", page: 1, limit: 200 },
    "/library",
    ctx,
  );
  assert.equal(page.total, 3);
  assert.equal(page.items.length, 3);
  assert.deepEqual(query.listDataIntegritySkips(), []);
});
