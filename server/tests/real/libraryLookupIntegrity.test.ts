// 保存値が読めない作品（integrity_error）は、パレットの lookup の tags・works・under の件数にも入らない。
import assert from "node:assert/strict";
import { test } from "node:test";
import { eq } from "drizzle-orm";
import { openDb } from "../../src/adapters/real/db.ts";
import { works } from "../../src/adapters/real/catalogSchema.ts";
import { refreshIntegrity } from "../../src/adapters/real/catalogIntegrity.ts";
import { lookupKeys } from "../../src/core/libraryLookup.ts";
import { createWorkRepos, makeWork, upsertTestWork } from "../helpers/workTestUtils.ts";
import { makeTestScope } from "../helpers/testDirectory.ts";
import { nts } from "../helpers/tag.ts";

function seed() {
  const scope = makeTestScope();
  const db = scope.own(openDb({ kind: "memory" }));
  const { query, catalog, user } = createWorkRepos(db);
  upsertTestWork(
    catalog,
    user,
    makeWork({ id: "work-ok", title: "正常な作品", tags: nts(["cv/共通", "共通タグ"]) }),
  );
  upsertTestWork(
    catalog,
    user,
    makeWork({
      id: "work-bad",
      title: "壊れた作品",
      tags: nts(["cv/共通", "壊れたタグ", "壊れ/パス"]),
    }),
  );
  db.catalog.update(works).set({ status: "unknown" }).where(eq(works.id, "work-bad")).run();
  refreshIntegrity(db);
  return { scope, query };
}

test("不整合の作品にだけ付いたタグは、tags に出ない。件数にも入らない", (t) => {
  const { scope, query } = seed();
  t.after(scope.cleanup);

  assert.deepEqual(query.lookupTagsAndWorks(lookupKeys("壊れ")).tags, []);
  assert.deepEqual(query.lookupTagsAndWorks(lookupKeys("共通")).tags, [
    { tag: "cv/共通", count: 1 },
    { tag: "共通タグ", count: 1 },
  ]);
});

test("不整合の作品は works に出ない", (t) => {
  const { scope, query } = seed();
  t.after(scope.cleanup);

  assert.deepEqual(query.lookupTagsAndWorks(lookupKeys("壊れた")).works, []);
  assert.deepEqual(
    query.lookupTagsAndWorks(lookupKeys("作品")).works.map((work) => work.id),
    ["work-ok"],
  );
});

test("不整合の作品は under の件数に入らない", (t) => {
  const { scope, query } = seed();
  t.after(scope.cleanup);

  assert.deepEqual(query.pathCountsOfAllWorks(), [{ path: "cv", count: 1 }]);
});

test("hasTagUnder は、`<パス>/` で始まるタグの範囲を見る（境界の隣の文字は含めない）", (t) => {
  const { scope, query } = seed();
  t.after(scope.cleanup);

  assert.equal(query.hasTagUnder("cv"), true);
  assert.equal(query.hasTagUnder("cv/共通"), false);
  assert.equal(query.hasTagUnder("c"), false);
  assert.equal(query.hasTagUnder("cv0"), false);
});
