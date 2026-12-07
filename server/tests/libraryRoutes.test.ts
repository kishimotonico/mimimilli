// POST /api/library/works・work-ids・groups（ADR-0049）を fixture / real の両方で検証する。
// 検索条件を本文で受け、旧口（/smart-folders/:id/…）と同じ作品・件数を返す。
import assert from "node:assert/strict";
import {
  EMPTY_QUERY,
  japaneseSortKey,
  type GroupValueItem,
  type LibraryGroupsResponse,
  type LibraryQuery,
  type SmartFolder,
  type WorkIdsResponse,
  type WorksPage,
} from "@mimimilli/shared";
import { defineContract, type ContractHarness } from "./helpers/contractHarness.ts";

const contract = defineContract({
  works: [
    { key: "a", tags: ["cv/x", "cv/y", "aa/bb/c", "ASMR"] },
    { key: "b", tags: ["cv/y", "ASMR"] },
    { key: "c", tags: ["耳かき"] },
    { key: "d", tags: ["cv/z"] },
  ],
});

const underTerm = (path: string) => ({ kind: "under" as const, path: path as never });
const tagTerm = (tag: string) => ({ kind: "tag" as const, tag: tag as never });
const query = (overrides: Partial<LibraryQuery>): LibraryQuery => ({
  ...EMPTY_QUERY,
  ...overrides,
});

const orOfTags = (...tags: string[]) => ({
  type: "or" as const,
  children: tags.map((tag) => ({ type: "tag" as const, tag })),
});

/** 同じ検索条件を保存した定義を作り、旧口で引く */
async function savedFolder(harness: ContractHarness, saved: LibraryQuery): Promise<string> {
  const res = await harness.send<SmartFolder>("POST", "/api/smart-folders", {
    name: "同じ条件",
    query: saved,
    sort: null,
    groupBy: null,
    groupSort: null,
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.id;
}

const SORT = "title-asc";

const QUERIES: Array<[string, LibraryQuery]> = [
  ["空", EMPTY_QUERY],
  ["タグ", query({ tags: { all: [tagTerm("cv/y")], none: [] } })],
  ["パターンと除外", query({ tags: { all: [underTerm("cv")], none: [tagTerm("ASMR")] } })],
  ["お気に入り", query({ bookmarked: true })],
  ["extra の OR", query({ extra: orOfTags("cv/x", "耳かき") })],
  [
    "キーワードの含む語と除外する語",
    query({
      keyword: [
        { text: "asmr", exclude: false },
        { text: "耳かき", exclude: true },
      ],
    }),
  ],
  ["追加日 N日以内", query({ added: { kind: "within", days: 7 } })],
  ["追加日 N日より前", query({ added: { kind: "before", days: 7 } })],
  [
    "追加日の範囲",
    query({ added: { kind: "range", from: "2020-01-01" as never, to: "2099-12-31" as never } }),
  ],
  ["最終再生 なし", query({ lastPlayed: { kind: "missing" } })],
  ["最終再生 N日より前", query({ lastPlayed: { kind: "before", days: 30 } })],
  ["長さの両端", query({ duration: { minMin: 1, maxMin: 120 } })],
  ["パターンの除外", query({ tags: { all: [], none: [underTerm("cv")] } })],
  [
    "欄と extra",
    query({ tags: { all: [tagTerm("ASMR")], none: [] }, extra: orOfTags("cv/x", "cv/z") }),
  ],
];

for (const [label, saved] of QUERIES) {
  contract(`作品一覧・作品ID は旧口と同じ作品を返す: ${label}`, async (harness) => {
    if (saved.bookmarked !== null) {
      await harness.send("PATCH", `/api/works/${harness.workId("b")}/bookmark`, {
        bookmarked: true,
      });
    }
    const folderId = await savedFolder(harness, saved);
    const old = await harness.json<WorksPage>(`/api/smart-folders/${folderId}/works?sort=${SORT}`);
    assert.equal(old.status, 200);
    const next = await harness.send<WorksPage>("POST", "/api/library/works", {
      query: saved,
      sort: SORT,
    });
    assert.equal(next.status, 200, JSON.stringify(next.body));
    assert.deepEqual(
      next.body.items.map((w) => w.id),
      old.body.items.map((w) => w.id),
    );
    assert.equal(next.body.total, old.body.total);

    const oldIds = await harness.json<WorkIdsResponse>(
      `/api/smart-folders/${folderId}/work-ids?sort=${SORT}`,
    );
    const nextIds = await harness.send<WorkIdsResponse>("POST", "/api/library/work-ids", {
      query: saved,
      sort: SORT,
    });
    assert.equal(nextIds.status, 200);
    assert.deepEqual(nextIds.body, oldIds.body);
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

contract("選んだ値は検索条件に足され、値が不正なら400", async (harness) => {
  const res = await harness.send<WorksPage>("POST", "/api/library/works", {
    query: query({ tags: { all: [underTerm("cv")], none: [] } }),
    group: { by: { kind: "prefix", prefix: "cv" }, value: "y" },
    sort: SORT,
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.deepEqual(
    res.body.items.map((w) => w.id).sort(),
    [harness.workId("a"), harness.workId("b")].sort(),
  );
  const bad = await harness.send("POST", "/api/library/works", {
    query: EMPTY_QUERY,
    group: { by: { kind: "addedYear" }, value: "20x5" },
    sort: SORT,
  });
  assert.equal(bad.status, 400);
});

contract(
  "契約に合わない要求は400（random に seed なし・未知のキー・検証を通らない検索条件）",
  async (harness) => {
    const bodies: unknown[] = [
      { query: EMPTY_QUERY, sort: "random" },
      { query: EMPTY_QUERY, sort: SORT, tags: [] },
      { query: EMPTY_QUERY },
      { sort: SORT },
      { query: { ...EMPTY_QUERY, tags: { all: [], none: [], any: [] } }, sort: SORT },
      { query: { ...EMPTY_QUERY, extra: { type: "or", children: [] } }, sort: SORT },
      { query: EMPTY_QUERY, sort: SORT, scanChange: "added" },
    ];
    for (const body of bodies) {
      for (const path of ["/api/library/works", "/api/library/work-ids"]) {
        const res = await harness.send(
          "POST",
          path,
          path.endsWith("work-ids") && (body as { scanChange?: string }).scanChange
            ? undefined
            : body,
        );
        if (path.endsWith("work-ids") && (body as { scanChange?: string }).scanChange) continue;
        assert.equal(res.status, 400, `${path} ${JSON.stringify(body)}`);
      }
    }
    const seeded = await harness.send("POST", "/api/library/works", {
      query: EMPTY_QUERY,
      sort: "random",
      seed: 7,
    });
    assert.equal(seeded.status, 200);
  },
);

contract(
  "値一覧は旧口と同じ値・件数を返し、各値に検索用のキー（sortKey）が入る",
  async (harness) => {
    const saved = query({ tags: { all: [], none: [tagTerm("耳かき")] } });
    const folderId = await savedFolder(harness, saved);
    for (const [groupBy, key] of [
      [{ kind: "tag" }, "tag"],
      [{ kind: "prefix", prefix: "cv" }, "prefix:cv"],
      [{ kind: "addedYear" }, "addedYear"],
    ] as const) {
      const old = await harness.json<GroupValueItem[]>(
        `/api/smart-folders/${folderId}/groups?groupBy=${encodeURIComponent(key)}&groupSort=count-desc`,
      );
      const next = await harness.send<LibraryGroupsResponse>("POST", "/api/library/groups", {
        query: saved,
        groupBy,
        groupSort: "count-desc",
      });
      assert.equal(next.status, 200, JSON.stringify(next.body));
      assert.deepEqual(next.body.items, old.body, key);
      for (const item of next.body.items) {
        assert.equal(
          item.sortKey,
          groupBy.kind === "addedYear" ? item.value : japaneseSortKey(item.value),
        );
      }
      assert.equal(next.body.paths === null, groupBy.kind !== "tag", key);
    }
  },
);

contract("tag の値一覧はパスごとの作品数を、同じ作品を1回だけ数えて返す", async (harness) => {
  const res = await harness.send<LibraryGroupsResponse>("POST", "/api/library/groups", {
    query: EMPTY_QUERY,
    groupBy: { kind: "tag" },
    groupSort: "count-desc",
  });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.paths, [
    { path: "aa", count: 1 },
    { path: "aa/bb", count: 1 },
    { path: "cv", count: 3 },
  ]);
  const narrowed = await harness.send<LibraryGroupsResponse>("POST", "/api/library/groups", {
    query: query({ tags: { all: [], none: [tagTerm("cv/z")] } }),
    groupBy: { kind: "tag" },
    groupSort: "count-desc",
  });
  assert.deepEqual(narrowed.body.paths, [
    { path: "aa", count: 1 },
    { path: "aa/bb", count: 1 },
    { path: "cv", count: 2 },
  ]);
  const missing = await harness.send("POST", "/api/library/groups", {
    query: EMPTY_QUERY,
    groupBy: { kind: "tag" },
  });
  assert.equal(missing.status, 400);
});
