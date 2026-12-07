// 行方不明の数・一括登録解除の対象・スキャン結果は一覧と同じ集合から出し、投影の列を書く経路は再検証する。
import assert from "node:assert/strict";
import { test } from "node:test";
import { eq } from "drizzle-orm";
import { emptyDlsiteState } from "@mimimilli/shared";
import { openDb } from "../../src/adapters/real/db.ts";
import { workDlsite, works } from "../../src/adapters/real/catalogSchema.ts";
import { refreshIntegrity } from "../../src/adapters/real/catalogIntegrity.ts";
import { Scanner } from "../../src/adapters/real/scanner.ts";
import { createWorkRepos, makeWork, upsertTestWork } from "../helpers/workTestUtils.ts";
import { makeTestDirectory, makeTestScope } from "../helpers/testDirectory.ts";
import { nts } from "../helpers/tag.ts";

const all = { type: "and" as const, children: [] };

function seedMissingPair(db: ReturnType<typeof openDb>) {
  const repos = createWorkRepos(db);
  for (const id of ["work-missing-good", "work-missing-bad"]) {
    upsertTestWork(
      repos.catalog,
      repos.user,
      makeWork({ id, status: "missing", tags: nts([`tag/${id}`]) }),
    );
    db.sqlite.run(
      "INSERT INTO work_dlsite (work_id, state_json) VALUES (?, ?) ON CONFLICT(work_id) DO UPDATE SET state_json = excluded.state_json",
      [id, JSON.stringify({ ...emptyDlsiteState(), rjCode: "RJ123456", status: "applied" })],
    );
  }
  db.catalog.update(works).set({ urlsJson: "{" }).where(eq(works.id, "work-missing-bad")).run();
  refreshIntegrity(db);
  return repos;
}

test("壊れた行方不明の作品は、行方不明の数・一覧・RJ付き候補・一括対象・タグ一覧から外れ、診断に出る", (t) => {
  const scope = makeTestScope();
  t.after(scope.cleanup);
  const db = scope.own(openDb({ kind: "memory" }));
  const { query } = seedMissingPair(db);

  assert.equal(query.countWorksByStatus("missing"), 1);
  assert.deepEqual(query.listWorkIdsByStatus("missing"), ["work-missing-good"]);
  assert.deepEqual(
    query.listMissingWorks("/library").map((work) => work.workId),
    ["work-missing-good"],
  );
  assert.deepEqual(
    query.listMissingWorksWithRjCode("/library").map((work) => work.workId),
    ["work-missing-good"],
  );
  assert.deepEqual(query.listAllTagNames(), ["tag/work-missing-good"]);
  assert.deepEqual(
    query.listDataIntegritySkips().map((skip) => skip.workId),
    ["work-missing-bad"],
  );
});

test("スキャン結果の missing は、行方不明の一覧と同じ集合の件数になる", async (t) => {
  const scope = makeTestScope();
  t.after(scope.cleanup);
  const db = scope.own(openDb({ kind: "memory" }));
  const repos = seedMissingPair(db);
  const scanRoot = makeTestDirectory("scan-missing-integrity");

  const { result } = await new Scanner(db, repos).scan(scanRoot.path, { full: true });

  assert.equal(result.missing, 1);
  assert.equal(repos.query.listMissingWorks("/library").length, 1);
});

test("DLsite の状態を書き直して読めるようになった作品は、同じ集合へ戻る", (t) => {
  const scope = makeTestScope();
  t.after(scope.cleanup);
  const db = scope.own(openDb({ kind: "memory" }));
  const { query, catalog, user } = createWorkRepos(db);
  upsertTestWork(catalog, user, makeWork({ id: "work-hidden" }));
  db.catalog
    .update(workDlsite)
    .set({ stateJson: "{" })
    .where(eq(workDlsite.workId, "work-hidden"))
    .run();
  refreshIntegrity(db);
  const countAll = () =>
    query.queryWorksByCondition(
      { condition: all, sort: "id-asc", page: 1, limit: 10 },
      "/library",
      { now: Date.now(), timeZone: "UTC" },
    ).total;
  assert.equal(countAll(), 0);

  catalog.publishDlsiteState("work-hidden", emptyDlsiteState());

  assert.equal(countAll(), 1);
  assert.deepEqual(query.listDataIntegritySkips(), []);
});

test("総時間を書き直して読めるようになった作品は、同じ集合へ戻る", (t) => {
  const scope = makeTestScope();
  t.after(scope.cleanup);
  const db = scope.own(openDb({ kind: "memory" }));
  const { query, catalog, user } = createWorkRepos(db);
  upsertTestWork(catalog, user, makeWork({ id: "work-duration" }));
  db.sqlite.run("UPDATE main.works SET total_duration_sec = 'abc' WHERE id = 'work-duration'");
  refreshIntegrity(db);
  assert.equal(query.listDataIntegritySkips().length, 1);

  catalog.syncTotalDurationSec({ id: "work-duration", totalDurationSec: null }, 12);

  assert.deepEqual(query.listDataIntegritySkips(), []);
});
