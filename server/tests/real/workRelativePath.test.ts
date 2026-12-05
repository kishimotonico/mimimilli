// 詳細（Work）の relativePath: ルート配下はルート相対、ルートの外は null
import assert from "node:assert/strict";
import { join, sep } from "node:path";
import { test } from "node:test";
import { openDb } from "../../src/adapters/real/db.ts";
import { getWorkFromCatalog } from "../../src/adapters/real/workRefresh.ts";
import { createWorkRepos, makeWork, upsertTestWork } from "../helpers/workTestUtils.ts";
import { makeTestScope } from "../helpers/testDirectory.ts";

test("getWorkFromCatalog は relativePath をルートとセットで返し、ルートの外では null にする", (t) => {
  const scope = makeTestScope();
  t.after(scope.cleanup);
  const db = scope.own(openDb({ kind: "memory" }));
  const { query, catalog, user } = createWorkRepos(db);
  const root = join(sep, "library");
  upsertTestWork(catalog, user, makeWork({ id: "w1", physicalPath: join(root, "genre", "w1") }));

  assert.equal(getWorkFromCatalog(query, "w1", root)?.relativePath, "genre/w1");
  assert.equal(getWorkFromCatalog(query, "w1", join(sep, "other"))?.relativePath, null);
});
