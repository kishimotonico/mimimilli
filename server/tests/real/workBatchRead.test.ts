// 作品のまとめ読み（展開・プレイリスト）の問い合わせ数が、作品の数に比例しないことを確かめる。
import assert from "node:assert/strict";
import { test } from "node:test";
import type { ResolvedVariant, WorkExpansionRequest } from "@mimimilli/shared";
import { openDb, type Db } from "../../src/adapters/real/db.ts";
import {
  expandWorksFromCatalog,
  getWorkFromCatalog,
  readWorksFromCatalog,
} from "../../src/adapters/real/workRefresh.ts";
import { SQLITE_IN_CHUNK_SIZE } from "../../src/adapters/real/workQuerySql.ts";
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

const IN_CHUNK = SQLITE_IN_CHUNK_SIZE;
/** 1作品あたりの重複しないファイル（track-1..3。2つめの構成は同じファイルを使う） */
const FILES_PER_WORK = 3;
const EXECUTIONS = new Set<string | symbol>(["all", "get", "run", "values"]);

/** 文の実行の回数を数える（準備の回数ではない） */
function countQueries(db: Db, run: () => void): number {
  let count = 0;
  const original = db.sqlite.query.bind(db.sqlite);
  db.sqlite.query = ((sql: string) => {
    const statement = original(sql);
    return new Proxy(statement, {
      get(target, prop) {
        const value = Reflect.get(target, prop, target);
        if (typeof value !== "function") return value;
        return (...args: unknown[]) => {
          if (EXECUTIONS.has(prop)) count += 1;
          return value.apply(target, args);
        };
      },
    });
  }) as Db["sqlite"]["query"];
  try {
    run();
  } finally {
    db.sqlite.query = original;
  }
  return count;
}

test("展開の SQL 実行数は、詳細・タグ・構成が作品900件ごと、probe がファイルパス900件ごとに1回", (t) => {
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

  const expected = (works: number) =>
    3 * Math.ceil(works / IN_CHUNK) + Math.ceil((FILES_PER_WORK * works) / IN_CHUNK);
  assert.equal(one.count, expected(1));

  for (let i = 2; i <= 300; i++) add(i);
  const ids300 = Array.from({ length: 300 }, (_, i) => `w-${i + 1}`);
  const many = expand([...ids300, "w-no-such"]);
  assert.equal(many.count, expected(300));
  assert.equal(many.result.length, 301);
  assert.deepEqual(many.result.at(-1), { workId: "w-no-such", found: false });
  const found = many.result.slice(0, 300);
  assert.ok(found.every((work) => work.found && work.tracks.length === 3));
  assert.deepEqual(
    found.map((work) => work.workId),
    ids300,
  );

  // 301作品はファイルパスが900を超え、probe だけが2回に分かれる
  add(301);
  assert.equal(expand([...ids300, "w-301"]).count, expected(301));
  assert.equal(expected(301), expected(300) + 1);
});

test("まとめ読みは、作品ごとの読み（getWorkFromCatalog）と同じ結果になる", (t) => {
  const scope = makeTestScope();
  t.after(scope.cleanup);
  const db = scope.own(openDb({ kind: "memory" }));
  const { query, catalog, user } = createWorkRepos(db);
  const sharedVariantId = crypto.randomUUID();
  const sharedTrackId = crypto.randomUUID();
  const ids: string[] = [];
  for (let i = 1; i <= 12; i++) {
    const withDuration = i % 3 !== 0;
    const shared: ResolvedVariant = {
      id: sharedVariantId,
      name: "shared",
      tracks: Array.from({ length: 1 + (i % 4) }, (_, k) => ({
        id: k === 0 ? sharedTrackId : crypto.randomUUID(),
        title: `t${k}`,
        file: `f${k % 2}.wav`,
        ...resolvedDuration(withDuration ? 10 + k : null),
      })),
    };
    const own = variantOf(2);
    const id = `w-${String(100 - i).padStart(3, "0")}`;
    ids.push(id);
    upsertTestWork(
      catalog,
      user,
      makeWork({
        id,
        variants: i % 2 ? [own, shared] : [shared, own],
        defaultVariantId: (i % 2 ? shared : own).id,
        tags: nts([`サークル/c${i}`, "ASMR"]),
      }),
    );
  }
  const batch = readWorksFromCatalog(query, [...ids, "no-such"], TEST_LIBRARY_ROOT, "test");
  assert.equal(batch.size, ids.length);
  for (const id of ids) {
    assert.deepEqual(batch.get(id), getWorkFromCatalog(query, id, TEST_LIBRARY_ROOT));
  }
});
