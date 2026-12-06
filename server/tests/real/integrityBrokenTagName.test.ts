// tags.name が文字列でない（BLOB など）作品は、その作品だけが不整合になり、検証・一覧・エクスポートは失敗しない。
import assert from "node:assert/strict";
import { test } from "node:test";
import { openDb } from "../../src/adapters/real/db.ts";
import { refreshIntegrity } from "../../src/adapters/real/catalogIntegrity.ts";
import { createWorkRepos, makeWork, upsertTestWork } from "../helpers/workTestUtils.ts";
import { makeTestScope } from "../helpers/testDirectory.ts";
import { nts } from "../helpers/tag.ts";

test("文字列でないタグ名は、その作品だけを不整合にして隔離する", (t) => {
  const scope = makeTestScope();
  t.after(scope.cleanup);
  const db = scope.own(openDb({ kind: "memory" }));
  const { query, catalog, user } = createWorkRepos(db);
  upsertTestWork(catalog, user, makeWork({ id: "work-good", tags: nts(["cv/正常"]) }));
  upsertTestWork(catalog, user, makeWork({ id: "work-bad", tags: nts(["cv/壊れ"]) }));
  db.sqlite.run("UPDATE main.tags SET name = X'00FF' WHERE name = 'cv/壊れ'");

  refreshIntegrity(db);

  assert.deepEqual(
    query.listDataIntegritySkips().map((skip) => skip.workId),
    ["work-bad"],
  );
  assert.deepEqual(
    query.listSummaries().summaries.map((summary) => summary.id),
    ["work-good"],
  );
  assert.deepEqual(query.listWorkTagSets(), [{ tags: ["cv/正常"] }]);
  assert.deepEqual(query.listAllTagNames(), ["cv/正常"]);
});
