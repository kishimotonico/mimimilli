// work-ids は一覧と同じく、root の外を指す作品を外す。
import assert from "node:assert/strict";
import { test } from "node:test";
import { openDb } from "../../src/adapters/real/db.ts";
import { createWorkRepos, makeWork, upsertTestWork } from "../helpers/workTestUtils.ts";
import { makeTestScope } from "../helpers/testDirectory.ts";

test("root の外を指す作品は、一覧と work-ids の両方から外れる", (t) => {
  const scope = makeTestScope();
  t.after(scope.cleanup);
  const db = scope.own(openDb({ kind: "memory" }));
  const { query, catalog, user } = createWorkRepos(db);
  upsertTestWork(catalog, user, makeWork({ id: "work-inside" }));
  upsertTestWork(
    catalog,
    user,
    makeWork({ id: "work-outside", status: "missing", physicalPath: "/old-root/work-outside" }),
  );
  const ctx = { now: Date.now(), timeZone: "UTC" };
  const request = { condition: { type: "and" as const, children: [] }, sort: "id-asc" as const };

  const page = query.queryWorksByCondition({ ...request, page: 1, limit: 100 }, "/library", ctx);
  const ids = query.queryWorkIdsByCondition(request, "/library", ctx);

  assert.deepEqual(
    page.items.map((item) => item.id),
    ["work-inside"],
  );
  assert.deepEqual(ids.ids, ["work-inside"]);
});
