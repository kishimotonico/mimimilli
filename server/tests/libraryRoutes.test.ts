// POST /api/library/works・work-ids・groups（ADR-0049）を fixture / real の両方で検証する。
// 期待値は、作品のタグから独立に書いた作品IDの集合と、値・件数の表。
import assert from "node:assert/strict";
import {
  EMPTY_QUERY,
  japaneseSortKey,
  type LibraryGroupsResponse,
  type LibraryQuery,
  type WorkIdsResponse,
  type WorksPage,
} from "@mimimilli/shared";
import { defineContract, type ContractHarness } from "./helpers/contractHarness.ts";

const WORKS = [
  { key: "a", tags: ["cv/x", "cv/y", "aa/bb/c", "ASMR"] },
  { key: "b", tags: ["cv/y", "ASMR"] },
  { key: "c", tags: ["耳かき"] },
  { key: "d", tags: ["cv/z"] },
];
const contract = defineContract({ works: WORKS });

const tagTerm = (tag: string) => ({ kind: "tag" as const, tag: tag as never });
const underTerm = (path: string) => ({ kind: "under" as const, path: path as never });
const query = (overrides: Partial<LibraryQuery>): LibraryQuery => ({
  ...EMPTY_QUERY,
  ...overrides,
});

const orOfTags = (...tags: string[]) => ({
  type: "or" as const,
  children: tags.map((tag) => ({ type: "tag" as const, tag })),
});

const SORT = "title-asc";
const FAVORITE = "b";

type Expected = (work: (typeof WORKS)[number]) => boolean;
const hasTag = (work: (typeof WORKS)[number], tag: string) => work.tags.includes(tag);
const underCv = (work: (typeof WORKS)[number]) => work.tags.some((tag) => tag.startsWith("cv/"));

/** 検索条件と、独立に書いた「当たる作品」の条件。作品 b だけをお気に入りにしてある */
const QUERIES: Array<[label: string, query: LibraryQuery, expected: Expected]> = [
  ["空", EMPTY_QUERY, () => true],
  ["タグ", query({ tags: { all: [tagTerm("cv/y")], none: [] } }), (w) => hasTag(w, "cv/y")],
  [
    "パターンと除外",
    query({ tags: { all: [underTerm("cv")], none: [tagTerm("ASMR")] } }),
    (w) => underCv(w) && !hasTag(w, "ASMR"),
  ],
  ["パターンの除外", query({ tags: { all: [], none: [underTerm("cv")] } }), (w) => !underCv(w)],
  ["お気に入り", query({ bookmarked: true }), (w) => w.key === FAVORITE],
  ["お気に入りでない", query({ bookmarked: false }), (w) => w.key !== FAVORITE],
  [
    "extra の OR",
    query({ extra: orOfTags("cv/x", "耳かき") }),
    (w) => hasTag(w, "cv/x") || hasTag(w, "耳かき"),
  ],
  [
    "欄と extra",
    query({ tags: { all: [tagTerm("ASMR")], none: [] }, extra: orOfTags("cv/x", "cv/z") }),
    (w) => hasTag(w, "ASMR") && (hasTag(w, "cv/x") || hasTag(w, "cv/z")),
  ],
  [
    "キーワードの含む語と除外する語",
    query({
      keyword: [
        { text: "asmr", exclude: false },
        { text: "耳かき", exclude: true },
      ],
    }),
    (w) => hasTag(w, "ASMR") && !hasTag(w, "耳かき"),
  ],
  ["追加日 N日以内", query({ added: { kind: "within", days: 7 } }), () => true],
  ["追加日 N日より前", query({ added: { kind: "before", days: 7 } }), () => false],
  [
    "追加日の範囲",
    query({ added: { kind: "range", from: "2020-01-01" as never, to: "2099-12-31" as never } }),
    () => true,
  ],
  ["最終再生 なし", query({ lastPlayed: { kind: "missing" } }), () => true],
  ["最終再生 N日より前", query({ lastPlayed: { kind: "before", days: 30 } }), () => false],
];

async function setup(harness: ContractHarness): Promise<void> {
  const res = await harness.send("PATCH", `/api/works/${harness.workId(FAVORITE)}/bookmark`, {
    bookmarked: true,
  });
  assert.equal(res.status, 200);
}

const idsOf = (harness: ContractHarness, expected: Expected): string[] =>
  WORKS.filter(expected)
    .map((work) => harness.workId(work.key))
    .sort();

for (const [label, saved, expected] of QUERIES) {
  contract(`作品一覧・作品ID は検索条件に当たる作品を返す: ${label}`, async (harness) => {
    await setup(harness);
    const next = await harness.send<WorksPage>("POST", "/api/library/works", {
      query: saved,
      sort: SORT,
    });
    assert.equal(next.status, 200, JSON.stringify(next.body));
    assert.deepEqual(next.body.items.map((w) => w.id).sort(), idsOf(harness, expected));
    assert.equal(next.body.total, idsOf(harness, expected).length);

    const ids = await harness.send<WorkIdsResponse>("POST", "/api/library/work-ids", {
      query: saved,
      sort: SORT,
    });
    assert.equal(ids.status, 200);
    assert.deepEqual([...ids.body.ids].sort(), idsOf(harness, expected));
    assert.deepEqual(
      ids.body.bookmarkedIds,
      ids.body.ids.filter((id) => id === harness.workId(FAVORITE)),
    );
  });
}

contract("limit: 0 は件数だけを返す", async (harness) => {
  const res = await harness.send<WorksPage>("POST", "/api/library/works", {
    query: query({ tags: { all: [underTerm("cv")], none: [] } }),
    sort: SORT,
    limit: 0,
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.total, 3);
  assert.deepEqual(res.body.items, []);
  const over = await harness.send("POST", "/api/library/works", {
    query: EMPTY_QUERY,
    sort: SORT,
    limit: 501,
  });
  assert.equal(over.status, 400);
});

contract("選んだ値は検索条件に足され、値は正規化し、不正なら400", async (harness) => {
  const cv = { kind: "prefix" as const, prefix: "cv" };
  const works = async (group: unknown) =>
    harness.send<WorksPage>("POST", "/api/library/works", {
      query: query({ tags: { all: [underTerm("cv")], none: [] } }),
      group,
      sort: SORT,
    });
  const ok = await works({ by: cv, value: " y " });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.deepEqual(ok.body.items.map((w) => w.id).sort(), [
    harness.workId("a"),
    harness.workId("b"),
  ]);
  for (const bad of [
    { by: cv, value: "   " },
    { by: { kind: "tag" }, value: "@year/2025" },
    { by: { kind: "tag" }, value: "" },
    { by: { kind: "addedYear" }, value: "20x5" },
    { by: { kind: "addedYear" }, value: "25" },
  ]) {
    assert.equal((await works(bad)).status, 400, JSON.stringify(bad));
  }
  const year = await works({
    by: { kind: "addedYear" },
    value: String(new Date().getUTCFullYear()),
  });
  assert.equal(year.status, 200);
  assert.equal(year.body.total, 3);
});

contract(
  "契約に合わない要求は400（3つの口とも。random に seed なし・未知のキー・検証を通らない検索条件・page/limit の範囲外）",
  async (harness) => {
    const bodies: unknown[] = [
      { query: EMPTY_QUERY, sort: "random" },
      { query: EMPTY_QUERY, sort: SORT, tags: [] },
      { query: EMPTY_QUERY },
      { sort: SORT },
      { query: { ...EMPTY_QUERY, tags: { all: [], none: [], any: [] } }, sort: SORT },
      { query: { ...EMPTY_QUERY, extra: { type: "or", children: [] } }, sort: SORT },
      { query: EMPTY_QUERY, sort: SORT, scanChange: "added" },
      { query: EMPTY_QUERY, sort: SORT, page: 0 },
      { query: EMPTY_QUERY, sort: SORT, limit: 501 },
    ];
    for (const body of bodies) {
      const res = await harness.send("POST", "/api/library/works", body);
      assert.equal(res.status, 400, JSON.stringify(body));
    }
    const selectionBodies: unknown[] = [
      { sort: SORT },
      { query: EMPTY_QUERY },
      { query: EMPTY_QUERY, sort: SORT, tags: [] },
      { query: { ...EMPTY_QUERY, tags: { all: [], none: [], any: [] } }, sort: SORT },
      { query: { ...EMPTY_QUERY, extra: { type: "or", children: [] } }, sort: SORT },
      { query: EMPTY_QUERY, sort: SORT, group: { by: { kind: "tag" }, value: "" } },
    ];
    for (const body of selectionBodies) {
      const res = await harness.send("POST", "/api/library/work-ids", body);
      assert.equal(res.status, 400, `work-ids: ${JSON.stringify(body)}`);
    }
    const groupBodies: unknown[] = [
      { query: EMPTY_QUERY, groupBy: { kind: "tag" } },
      { query: EMPTY_QUERY, groupSort: "count-desc" },
      { query: EMPTY_QUERY, groupBy: { kind: "tag" }, groupSort: "count-desc", sort: SORT },
      {
        query: { ...EMPTY_QUERY, extra: { type: "or", children: [] } },
        groupBy: { kind: "tag" },
        groupSort: "count-desc",
      },
    ];
    for (const body of groupBodies) {
      const res = await harness.send("POST", "/api/library/groups", body);
      assert.equal(res.status, 400, `groups: ${JSON.stringify(body)}`);
    }
    const noSeed = await harness.send("POST", "/api/library/work-ids", {
      query: EMPTY_QUERY,
      sort: "random",
    });
    assert.equal(noSeed.status, 400);
    const unknownKey = await harness.send("POST", "/api/library/work-ids", {
      query: EMPTY_QUERY,
      sort: SORT,
      page: 1,
    });
    assert.equal(unknownKey.status, 400);
    const seeded = await harness.send<WorksPage>("POST", "/api/library/works", {
      query: EMPTY_QUERY,
      sort: "random",
      seed: 7,
    });
    assert.equal(seeded.status, 200);
    assert.equal(seeded.body.items.length, WORKS.length);
  },
);

contract("タグは80個まで。超えたら作品一覧も値一覧も400", async (harness) => {
  const tags = (n: number) => Array.from({ length: n }, (_, i) => tagTerm(`t/${i}`));
  const tagsQuery = (n: number) => query({ tags: { all: tags(n), none: [] } });
  assert.equal(
    (await harness.send("POST", "/api/library/works", { query: tagsQuery(80), sort: SORT })).status,
    200,
  );
  assert.equal(
    (await harness.send("POST", "/api/library/works", { query: tagsQuery(81), sort: SORT })).status,
    400,
  );
  const groups = (n: number) => group(harness, { query: tagsQuery(n), groupBy: { kind: "tag" } });
  assert.equal((await groups(80)).status, 200);
  assert.equal((await groups(81)).status, 400);
});

const group = (
  harness: ContractHarness,
  body: { query?: LibraryQuery; groupBy: unknown; groupSort?: string },
) =>
  harness.send<LibraryGroupsResponse>("POST", "/api/library/groups", {
    query: EMPTY_QUERY,
    groupSort: "count-desc",
    ...body,
  });

const pairs = (response: LibraryGroupsResponse) =>
  response.items.map((item) => [item.value, item.count]);

contract(
  "値一覧は件数の多い順で、同数なら読み→値のバイト順。各値に検索用のキー（sortKey）が入る",
  async (harness) => {
    const withoutEarpick = query({ tags: { all: [], none: [tagTerm("耳かき")] } });
    const tag = await group(harness, { query: withoutEarpick, groupBy: { kind: "tag" } });
    assert.equal(tag.status, 200, JSON.stringify(tag.body));
    assert.deepEqual(pairs(tag.body), [
      ["ASMR", 2],
      ["cv/y", 2],
      ["aa/bb/c", 1],
      ["cv/x", 1],
      ["cv/z", 1],
    ]);
    const prefix = await group(harness, {
      query: withoutEarpick,
      groupBy: { kind: "prefix", prefix: "cv" },
    });
    assert.deepEqual(pairs(prefix.body), [
      ["y", 2],
      ["x", 1],
      ["z", 1],
    ]);
    const year = await group(harness, { query: withoutEarpick, groupBy: { kind: "addedYear" } });
    assert.deepEqual(pairs(year.body), [[String(new Date().getUTCFullYear()), 3]]);
    for (const response of [tag, prefix]) {
      for (const item of response.body.items)
        assert.equal(item.sortKey, japaneseSortKey(item.value));
    }
    for (const item of year.body.items) assert.equal(item.sortKey, item.value);
    assert.equal(tag.body.paths !== null, true);
    assert.equal(prefix.body.paths, null);
    assert.equal(year.body.paths, null);
  },
);

contract(
  "値一覧は groupSort の並びで返り、groupSort の省略・不正な groupBy は400",
  async (harness) => {
    const names = async (groupSort: string) =>
      (
        await group(harness, { groupBy: { kind: "prefix", prefix: "cv" }, groupSort })
      ).body.items.map((item) => item.value);
    assert.deepEqual(await names("name-asc"), ["x", "y", "z"]);
    assert.deepEqual(await names("name-desc"), ["z", "y", "x"]);
    const omitted = await harness.send("POST", "/api/library/groups", {
      query: EMPTY_QUERY,
      groupBy: { kind: "tag" },
    });
    assert.equal(omitted.status, 400);
    assert.equal((await group(harness, { groupBy: { kind: "nope" } })).status, 400);
    assert.equal(
      (await group(harness, { groupBy: { kind: "tag" }, groupSort: "random" })).status,
      400,
    );
  },
);

contract("tag の値一覧はパスごとの作品数を、同じ作品を1回だけ数えて返す", async (harness) => {
  const res = await group(harness, { groupBy: { kind: "tag" } });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.paths, [
    { path: "aa", count: 1 },
    { path: "aa/bb", count: 1 },
    { path: "cv", count: 3 },
  ]);
  const narrowed = await group(harness, {
    query: query({ tags: { all: [], none: [tagTerm("cv/z")] } }),
    groupBy: { kind: "tag" },
  });
  assert.deepEqual(narrowed.body.paths, [
    { path: "aa", count: 1 },
    { path: "aa/bb", count: 1 },
    { path: "cv", count: 2 },
  ]);
});

contract("値一覧は検索条件・選んだ値で母集団を絞る", async (harness) => {
  const narrowed = await group(harness, {
    query: query({ tags: { all: [tagTerm("cv/y")], none: [] } }),
    groupBy: { kind: "tag" },
  });
  assert.deepEqual(pairs(narrowed.body), [
    ["ASMR", 2],
    ["cv/y", 2],
    ["aa/bb/c", 1],
    ["cv/x", 1],
  ]);
});
