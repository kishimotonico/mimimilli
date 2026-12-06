// 投影の公開で行方不明にした作品も、同じトランザクションで保存値を再検証する。
import assert from "node:assert/strict";
import { test } from "node:test";
import { eq } from "drizzle-orm";
import { openDb } from "../../src/adapters/real/db.ts";
import { works } from "../../src/adapters/real/catalogSchema.ts";
import { ScanUpsertBatch } from "../../src/adapters/real/scanUpsertBatch.ts";
import { createWorkRepos, makeWork, upsertTestWork } from "../helpers/workTestUtils.ts";
import { makeTestScope } from "../helpers/testDirectory.ts";

test("publishWork で missing にした作品の壊れた保存値が integrity_error に載る", (t) => {
  const scope = makeTestScope();
  t.after(scope.cleanup);
  const db = scope.own(openDb({ kind: "memory" }));
  const { query, catalog, user } = createWorkRepos(db);
  upsertTestWork(catalog, user, makeWork({ id: "work-missing" }));
  db.catalog.update(works).set({ urlsJson: "{" }).where(eq(works.id, "work-missing")).run();
  assert.deepEqual(query.listDataIntegritySkips(), []);

  new ScanUpsertBatch(db, catalog, user).publishWork(["work-missing"]);

  assert.deepEqual(
    query.listDataIntegritySkips().map((skip) => skip.workId),
    ["work-missing"],
  );
});
