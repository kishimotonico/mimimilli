// 作品のまとめ読み（展開・プレイリスト）の問い合わせ数が、作品の数に比例しないことを確かめる。
import assert from "node:assert/strict";
import { test } from "node:test";
import type { ResolvedVariant, WorkExpansionRequest } from "@mimimilli/shared";
import { openDb, type Db } from "../../src/adapters/real/db.ts";
import { expandWorksFromCatalog } from "../../src/adapters/real/workRefresh.ts";
import {
  createWorkRepos,
  makeWork,
  resolvedDuration,
  TEST_LIBRARY_ROOT,
  upsertTestWork,
} from "../helpers/workTestUtils.ts";
import { makeTestScope } from "../helpers/testDirectory.ts";
import { nts } from "../helpers/tag.ts";

function variantOf(trackCount: number): ResolvedVariant {
  return {
    id: crypto.randomUUID(),
    name: "default",
    tracks: Array.from({ length: trackCount }, (_, i) => ({
      id: crypto.randomUUID(),
      title: `track-${i + 1}`,
      file: `track-${i + 1}.wav`,
      ...resolvedDuration(60),
    })),
  };
}

function countQueries(db: Db, run: () => void): number {
  let count = 0;
  const original = db.sqlite.query.bind(db.sqlite);
  db.sqlite.query = ((sql: string) => {
    count += 1;
    return original(sql);
  }) as Db["sqlite"]["query"];
  try {
    run();
  } finally {
    db.sqlite.query = original;
  }
  return count;
}

test("展開の SQL 発行数は、300作品でも1作品のときと同じ", (t) => {
  const scope = makeTestScope();
  t.after(scope.cleanup);
  const db = scope.own(openDb({ kind: "memory" }));
  const { query, catalog, user } = createWorkRepos(db);

  const request = (id: string): WorkExpansionRequest["works"][number] => ({
    workId: id,
    variant: { kind: "default" },
  });
  const expand = (ids: string[]) => {
    let result: ReturnType<typeof expandWorksFromCatalog> = [];
    const count = countQueries(db, () => {
      result = expandWorksFromCatalog(query, ids.map(request), TEST_LIBRARY_ROOT);
    });
    return { count, result };
  };
  const add = (i: number) => {
    const variant = variantOf(3);
    upsertTestWork(
      catalog,
      user,
      makeWork({
        id: `w-${i}`,
        variants: [variant, variantOf(2)],
        defaultVariantId: variant.id,
        tags: nts(["サークル/ほげ", "ASMR"]),
      }),
    );
  };

  add(1);
  const one = expand(["w-1"]);
  assert.ok(one.count > 0, "計測対象のクエリが発行されていません");

  for (let i = 2; i <= 300; i++) add(i);
  const ids = Array.from({ length: 300 }, (_, i) => `w-${i + 1}`);
  const many = expand([...ids, "w-no-such"]);

  assert.equal(many.count, one.count, `N=1: ${one.count}, N=300: ${many.count}`);
  assert.equal(many.result.length, 301);
  assert.deepEqual(many.result.at(-1), { workId: "w-no-such", found: false });
  const found = many.result.slice(0, 300);
  assert.ok(found.every((work) => work.found && work.tracks.length === 3));
  assert.deepEqual(
    found.map((work) => work.workId),
    ids,
  );
});
