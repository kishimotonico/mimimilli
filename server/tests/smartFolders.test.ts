// /api/smart-folders 以下の契約（ADR-0040）を fixture / real の両方で検証する。
import assert from "node:assert/strict";
import {
  definitionOf,
  EMPTY_QUERY,
  type LibraryQuery,
  SMART_FOLDER_TEMPLATES,
  type SmartFolder,
  type WorksPage,
} from "@mimimilli/shared";
import { defineContract, SEED_ADDED_AT, type ContractHarness } from "./helpers/contractHarness.ts";

const SEED_YEAR = new Date(SEED_ADDED_AT).getUTCFullYear();

const contract = defineContract({
  works: [
    { key: "a", tags: ["cv/x", "ASMR"] },
    { key: "b", tags: ["cv/y"] },
    { key: "c", tags: ["耳かき"] },
  ],
});
const emptyLibrary = defineContract({ works: [] });

const SEEDED_IDS = SMART_FOLDER_TEMPLATES.filter((t) => t.seeded).map((t) => t.id);
const tagQuery = (tag: string): LibraryQuery => ({
  ...EMPTY_QUERY,
  tags: { all: [{ kind: "tag", tag: tag as never }], none: [] },
});
const write = (name: string, query: unknown = EMPTY_QUERY, extra: object = {}) => ({
  name,
  query,
  sort: { id: "added-desc", fixed: false },
  groupBy: null,
  groupSort: null,
  ...extra,
});

async function list(harness: ContractHarness): Promise<SmartFolder[]> {
  const { status, body } = await harness.json<SmartFolder[]>("/api/smart-folders");
  assert.equal(status, 200);
  return body;
}

async function create(harness: ContractHarness, name: string, query?: unknown) {
  const res = await harness.send<SmartFolder>("POST", "/api/smart-folders", write(name, query));
  assert.equal(res.status, 201);
  return res.body;
}

async function counts(harness: ContractHarness): Promise<Record<string, number>> {
  const { status, body } = await harness.json<Record<string, number>>("/api/smart-folders/counts");
  assert.equal(status, 200);
  return body;
}

contract("一覧は既定が順に並ぶ", async (harness) => {
  const folders = await list(harness);
  assert.deepEqual(
    folders.map((f) => f.id),
    SEEDED_IDS,
  );
  assert.deepEqual(
    folders.map((f) => f.position),
    folders.map((_, i) => i),
  );
});

contract("件数は出すものと隠す判定が要るものだけ GET /counts に入る", async (harness) => {
  assert.deepEqual(await counts(harness), {
    recent: 0,
    added: 3,
    fav: 0,
    error: 0,
  });
});

emptyLibrary("空のライブラリでは件数が0になる", async (harness) => {
  assert.deepEqual(await counts(harness), {
    recent: 0,
    added: 0,
    fav: 0,
    error: 0,
  });
});

contract("グループ分け付きの行は、条件がエラーだけでも数えない", async (harness) => {
  const created = await harness.send<SmartFolder>(
    "POST",
    "/api/smart-folders",
    write(
      "エラー別",
      { ...EMPTY_QUERY, error: true },
      { groupBy: { kind: "tag" }, groupSort: "count-desc" },
    ),
  );
  assert.equal(created.status, 201);
  assert.ok(!(created.body.id in (await counts(harness))));
});

const patch = (harness: ContractHarness, id: string, body: unknown) =>
  harness.send<SmartFolder>("PATCH", `/api/smart-folders/${id}`, body);
const GROUPED = { groupBy: { kind: "addedYear" }, groupSort: "name-desc" };

contract("作成は sf-<uuid> を採番して末尾に追加する", async (harness) => {
  const created = await create(harness, "cv/x だけ", tagQuery("CV/x"));
  assert.match(created.id, /^sf-[0-9a-f-]{36}$/);
  assert.equal(created.position, SEEDED_IDS.length);
  assert.deepEqual(created.query, tagQuery("cv/x"));
  assert.equal((await counts(harness))[created.id], 1);
  assert.equal((await list(harness)).at(-1)!.id, created.id);
});

contract("作成は任意の id と position を受け、既存の id は409、形式違反は400", async (harness) => {
  const before = await list(harness);
  const custom = await harness.send<SmartFolder>(
    "POST",
    "/api/smart-folders",
    write("自分で ID", EMPTY_QUERY, { id: "my-folder-1", position: 1 }),
  );
  assert.equal(custom.status, 201);
  assert.equal(custom.body.id, "my-folder-1");
  assert.equal(custom.body.position, 1);
  const after = await list(harness);
  assert.deepEqual(
    after.map((f) => f.id),
    [before[0]!.id, "my-folder-1", ...before.slice(1).map((f) => f.id)],
  );

  const dup = await harness.send(
    "POST",
    "/api/smart-folders",
    write("重複", EMPTY_QUERY, { id: "fav" }),
  );
  assert.equal(dup.status, 409);
  const badId = await harness.send(
    "POST",
    "/api/smart-folders",
    write("不正", EMPTY_QUERY, { id: "Upper" }),
  );
  assert.equal(badId.status, 400);
});

contract("削除した行は同じ ID・位置・作成日時を送って POST で戻せる", async (harness) => {
  const created = await create(harness, "戻す", tagQuery("cv/x"));
  await create(harness, "後ろ");
  const before = await list(harness);
  await harness.request(`/api/smart-folders/${created.id}`, { method: "DELETE" });

  const { createdAt: _createdAt, ...row } = created;
  const restored = await harness.send<SmartFolder>("POST", "/api/smart-folders", row);
  assert.equal(restored.status, 201);
  assert.equal(restored.body.id, created.id);
  assert.equal(restored.body.position, created.position);
  assert.deepEqual(
    (await list(harness)).map((f) => [f.id, f.position]),
    before.map((f) => [f.id, f.position]),
  );
  assert.equal((await harness.send("POST", "/api/smart-folders", row)).status, 409);
});

contract("位置が埋まっていれば、その位置以降を後ろへ送って順序を保つ", async (harness) => {
  const created = await create(harness, "中");
  const tail = await create(harness, "末");
  await harness.request(`/api/smart-folders/${created.id}`, { method: "DELETE" });
  const added = await create(harness, "新");
  assert.equal(added.position, tail.position + 1);
  const { createdAt: _createdAt, ...row } = { ...created, position: tail.position };
  const restored = await harness.send<SmartFolder>("POST", "/api/smart-folders", row);
  assert.equal(restored.body.position, tail.position);
  const ids = (await list(harness)).map((f) => f.id);
  assert.deepEqual(ids.slice(-3), [created.id, tail.id, added.id]);
});

contract("既定から追加は、テンプレートの定義と固定 ID を送って POST で作る", async (harness) => {
  const template = SMART_FOLDER_TEMPLATES.find((t) => t.id === "by-series")!;
  const added = await harness.send<SmartFolder>("POST", "/api/smart-folders", {
    ...definitionOf(template),
    id: template.id,
  });
  assert.equal(added.status, 201);
  assert.equal(added.body.id, "by-series");
  assert.deepEqual(added.body.groupBy, { kind: "prefix", prefix: "シリーズ" });
  assert.equal(added.body.groupSort, "count-desc");
  assert.deepEqual(added.body.sort, { id: "title-asc", fixed: false });
  assert.equal(added.body.position, SEEDED_IDS.length);
});

contract("検索条件の上限: タグは80個まで、深い入れ子は400", async (harness) => {
  const tags = (n: number) => Array.from({ length: n }, (_, i) => ({ kind: "tag", tag: `t/${i}` }));
  const tagsQuery = (n: number) => ({ ...EMPTY_QUERY, tags: { all: tags(n), none: [] } });
  const created = await harness.send("POST", "/api/smart-folders", write("80", tagsQuery(80)));
  assert.equal(created.status, 201);
  const over = await harness.send("POST", "/api/smart-folders", write("81", tagsQuery(81)));
  assert.equal(over.status, 400);

  const deep = '{"type":"not","child":'.repeat(20000) + '{"type":"bookmarked"}' + "}".repeat(20000);
  const queryJson = (extra: string) =>
    JSON.stringify({ ...EMPTY_QUERY, extra: "EXTRA" }).replace('"EXTRA"', extra);
  for (const [method, path] of [
    ["POST", "/api/smart-folders"],
    ["PATCH", "/api/smart-folders/fav"],
  ] as const) {
    const body =
      method === "POST"
        ? `{"name":"x","sort":null,"groupBy":null,"groupSort":null,"query":${queryJson(deep)}}`
        : `{"query":${queryJson(deep)}}`;
    const res = await harness.request(path, {
      method,
      headers: { "content-type": "application/json" },
      body,
    });
    assert.equal(res.status, 400, `${method} ${path}`);
  }
});

contract("チップは100個まで。超えたら作品一覧も値一覧も400", async (harness) => {
  const tags = (n: number) => Array.from({ length: n }, (_, i) => `t/${i}`);
  const query = (n: number) =>
    tags(n)
      .map((tag) => `tags=${encodeURIComponent(tag)}`)
      .join("&");
  const works = (n: number) =>
    harness.request(`/api/smart-folders/all/works?sort=added-desc&${query(n)}`);
  assert.equal((await works(100)).status, 200);
  assert.equal((await works(101)).status, 400);
  const groups = (n: number) =>
    harness.request(`/api/smart-folders/all/groups?groupBy=tag&groupSort=count-desc&${query(n)}`);
  assert.equal((await groups(100)).status, 200);
  assert.equal((await groups(101)).status, 400);
});

contract("更新は PATCH で、送った列だけを書き、ほかの列を巻き戻さない", async (harness) => {
  const created = await create(harness, "元", { ...EMPTY_QUERY, bookmarked: true });
  // 別の画面での更新が先に入っていても、送らなかった列は巻き戻さない
  await patch(harness, created.id, {
    name: "別タブで改名",
    sort: { id: "title-asc", fixed: true },
  });

  const tag = tagQuery("ASMR");
  const res = await patch(harness, created.id, { query: tag });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.query, tag);
  assert.equal(res.body.name, "別タブで改名");
  assert.deepEqual(res.body.sort, { id: "title-asc", fixed: true });
  assert.equal(res.body.createdAt, created.createdAt);
  assert.equal(res.body.position, created.position);

  const inherit = await patch(harness, created.id, { sort: null });
  assert.equal(inherit.body.sort, null);
  assert.deepEqual(inherit.body.query, tag);

  const grouped = await patch(harness, created.id, GROUPED);
  assert.equal(grouped.status, 200);
  assert.deepEqual(grouped.body.groupBy, { kind: "addedYear" });
  assert.equal(grouped.body.groupSort, "name-desc");
  assert.equal(grouped.body.name, "別タブで改名");

  const resorted = await patch(harness, created.id, { groupSort: "last-played" });
  assert.equal(resorted.body.groupSort, "last-played");
  assert.deepEqual(resorted.body.groupBy, { kind: "addedYear" });

  const ungrouped = await patch(harness, created.id, { groupBy: null, groupSort: null });
  assert.equal(ungrouped.body.groupBy, null);
  assert.equal(ungrouped.body.groupSort, null);
  assert.equal((await list(harness)).find((f) => f.id === created.id)!.name, "別タブで改名");
});

contract("更新は今の行に重ねた形を adapter の中で検証し、違反なら書かない", async (harness) => {
  const plain = await create(harness, "なし");
  const result = await harness.adapter.updateSmartFolder(plain.id, { groupSort: "count-desc" });
  assert.ok(result && "violation" in result);
  assert.equal((await harness.adapter.getSmartFolder(plain.id))?.groupSort, null);
});

contract("PATCH は不正な本文を400、無い行を404で弾く", async (harness) => {
  const created = await create(harness, "雨");
  assert.equal((await patch(harness, created.id, { sort: "x" })).status, 400);
  assert.equal((await patch(harness, created.id, { sort: { id: "added-desc" } })).status, 400);
  assert.equal(
    (await patch(harness, created.id, { sort: { id: "added-desc", fixed: 1 } })).status,
    400,
  );
  assert.equal((await patch(harness, created.id, { query: { keyword: [] } })).status, 400);
  assert.equal((await patch(harness, "sf-nope", { name: "x" })).status, 404);
});

contract(
  "グループ分けと値の並びの組が合わない作成・更新は400で、行は変わらない",
  async (harness) => {
    const grouped = { groupBy: { kind: "tag" } };
    const rejected = await harness.send(
      "POST",
      "/api/smart-folders",
      write("a", EMPTY_QUERY, grouped),
    );
    assert.equal(rejected.status, 400);
    const plain = await create(harness, "なし");
    assert.equal((await patch(harness, plain.id, grouped)).status, 400);

    const withGroup = await harness.send<SmartFolder>(
      "POST",
      "/api/smart-folders",
      write("年別", EMPTY_QUERY, GROUPED),
    );
    assert.equal(withGroup.status, 201);
    assert.equal((await patch(harness, withGroup.body.id, { groupBy: null })).status, 400);
    const after = (await list(harness)).find((f) => f.id === withGroup.body.id)!;
    assert.deepEqual(after.groupBy, { kind: "addedYear" });
    assert.equal(after.groupSort, "name-desc");
    assert.ok((await list(harness)).every((f) => f.name !== "a"));
  },
);

contract("検索条件の検証エラーはスキーマの文言を返す", async (harness) => {
  const body = (query: unknown) => write("x", query);
  const empty = await harness.send(
    "POST",
    "/api/smart-folders",
    body({ ...EMPTY_QUERY, extra: { type: "or", children: [] } }),
  );
  assert.equal(empty.status, 400);
  assert.equal(empty.body.error.message, "子の無い and・or は使えません");
  const patched = await harness.send("PATCH", "/api/smart-folders/fav", {
    query: { ...EMPTY_QUERY, extra: { type: "or", children: [] } },
  });
  assert.equal(patched.body.error.message, "子の無い and・or は使えません");
  const conflict = await harness.send(
    "POST",
    "/api/smart-folders",
    body({ ...EMPTY_QUERY, bookmarked: "yes" }),
  );
  assert.equal(conflict.status, 400);
  const shape = await harness.send("POST", "/api/smart-folders", body({ type: "nope" }));
  assert.equal(shape.status, 400);
  assert.equal(shape.body.error.message, "作成内容が不正です");
  const fixedWithoutSort = await harness.send("POST", "/api/smart-folders", {
    ...write("x"),
    sort: { id: null, fixed: true },
  });
  assert.equal(fixedWithoutSort.status, 400);
});

contract("行の不変条件の違反は、違反の説明を400で返す", async (harness) => {
  const res = await harness.send("PATCH", "/api/smart-folders/all", {
    query: { ...EMPTY_QUERY, bookmarked: true },
  });
  assert.equal(res.status, 400);
  assert.equal(res.body.error.message, "「すべて」の条件は空のままにしてください");
  const pair = await harness.send("PATCH", "/api/smart-folders/fav", { groupSort: "count-desc" });
  assert.equal(pair.body.error.message, "ソートはグループ分けがあるときだけ指定します");
});

contract("既定の行は自作と同じに変えられる", async (harness) => {
  const renamed = await patch(harness, "recent", {
    name: "最近",
    query: { ...EMPTY_QUERY, bookmarked: true },
    sort: { id: "title-asc", fixed: false },
    ...GROUPED,
  });
  assert.equal(renamed.status, 200);
  assert.equal(renamed.body.name, "最近");
  assert.deepEqual(renamed.body.groupBy, { kind: "addedYear" });
  assert.equal(
    (await patch(harness, "by-cv", { groupSort: "name-asc" })).body.groupSort,
    "name-asc",
  );
  assert.equal((await patch(harness, "by-cv", { groupBy: { kind: "tag" } })).status, 200);
  assert.equal((await list(harness)).find((f) => f.id === "by-year")!.groupSort, "name-desc");
});

contract("「すべて」は並びだけ変えられ、名前の変更や削除は400", async (harness) => {
  assert.equal((await patch(harness, "all", { name: "全部" })).status, 400);
  const sorted = await patch(harness, "all", { sort: { id: "title-asc", fixed: false } });
  assert.equal(sorted.status, 200);
  assert.deepEqual(sorted.body.sort, { id: "title-asc", fixed: false });
  assert.equal(sorted.body.name, "すべて");

  const del = await harness.request("/api/smart-folders/all", { method: "DELETE" });
  assert.equal(del.status, 400);
  assert.ok((await list(harness)).some((f) => f.id === "all"));
});

contract("消した「すべて」は、保存できる形のときだけ POST で戻せる", async (harness) => {
  const all = (await list(harness)).find((f) => f.id === "all")!;
  const { createdAt: _createdAt, ...row } = all;
  // 一時的に「すべて」が無い状態は、adapter を直接触って作る
  await harness.adapter.deleteSmartFolder("all");
  const bad = await harness.send("POST", "/api/smart-folders", { ...row, name: "全部" });
  assert.equal(bad.status, 400);
  const ok = await harness.send<SmartFolder>("POST", "/api/smart-folders", row);
  assert.equal(ok.status, 201);
  assert.equal(ok.body.id, "all");
});

contract("削除は既定のものも可能で、無い ID は404", async (harness) => {
  const del = await harness.request("/api/smart-folders/fav", { method: "DELETE" });
  assert.equal(del.status, 204);
  assert.ok(!(await list(harness)).some((f) => f.id === "fav"));
  const again = await harness.request("/api/smart-folders/fav", { method: "DELETE" });
  assert.equal(again.status, 404);
});

contract("並べ替えは全件の順序を置き換え、過不足があれば400", async (harness) => {
  const ids = (await list(harness)).map((f) => f.id);
  const reversed = [...ids].reverse();
  const put = await harness.send<SmartFolder[]>("PUT", "/api/smart-folders/order", {
    ids: reversed,
  });
  assert.equal(put.status, 200);
  assert.deepEqual(
    put.body.map((f) => f.id),
    reversed,
  );
  assert.deepEqual(
    (await list(harness)).map((f) => f.id),
    reversed,
  );

  for (const bad of [ids.slice(1), [...ids, "sf-nope"], [...ids.slice(1), ids[1]!]]) {
    const res = await harness.send("PUT", "/api/smart-folders/order", { ids: bad });
    assert.equal(res.status, 400);
  }
});

contract("値一覧は groupSort の並びで返り、groupSort の省略は400", async (harness) => {
  const names = async (groupSort: string) => {
    const res = await harness.json<Array<{ value: string; sortKey: string }>>(
      `/api/smart-folders/all/groups?groupBy=prefix:cv&groupSort=${groupSort}`,
    );
    assert.equal(res.status, 200);
    return res.body.map((item) => item.value);
  };
  assert.deepEqual(await names("name-asc"), ["x", "y"]);
  assert.deepEqual(await names("name-desc"), ["y", "x"]);
  assert.equal(
    (await harness.request("/api/smart-folders/all/groups?groupBy=prefix:cv")).status,
    400,
  );
  assert.equal(
    (await harness.request("/api/smart-folders/by-cv/groups?groupSort=count-desc")).status,
    400,
  );
  const bad = await harness.request("/api/smart-folders/all/groups?groupBy=tag&groupSort=random");
  assert.equal(bad.status, 400);
});

contract("作品一覧は条件・チップ・検索語・グループの値を AND で評価する", async (harness) => {
  const folder = await create(harness, "cv", {
    ...EMPTY_QUERY,
    tags: { all: [{ kind: "under", path: "cv" }], none: [] },
  });
  const works = await harness.json<WorksPage>(
    `/api/smart-folders/${folder.id}/works?sort=title-asc`,
  );
  assert.equal(works.status, 200);
  assert.equal(works.body.total, 2);

  const chip = await harness.json<WorksPage>(
    `/api/smart-folders/${folder.id}/works?sort=title-asc&tags=${encodeURIComponent("cv/x")}`,
  );
  assert.deepEqual(
    chip.body.items.map((w) => w.id),
    [harness.workId("a")],
  );

  const q = await harness.json<WorksPage>(
    `/api/smart-folders/${folder.id}/works?sort=title-asc&q=b`,
  );
  assert.deepEqual(
    q.body.items.map((w) => w.id),
    [harness.workId("b")],
  );

  const padded = await harness.json<WorksPage>(
    `/api/smart-folders/${folder.id}/works?sort=title-asc&q=%20%20b%20`,
  );
  assert.deepEqual(
    padded.body.items.map((w) => w.id),
    [harness.workId("b")],
  );
  const blank = await harness.json<WorksPage>(
    `/api/smart-folders/${folder.id}/works?sort=title-asc&q=%20%20`,
  );
  assert.equal(blank.body.total, 2);

  const byCv = await harness.json<WorksPage>(
    `/api/smart-folders/by-cv/works?sort=title-asc&group=y`,
  );
  assert.deepEqual(
    byCv.body.items.map((w) => w.id),
    [harness.workId("b")],
  );
});

contract(
  "作品一覧の要求が契約に合わなければ400（契約にないキー・seed なしの random・不正な @ タグ）",
  async (harness) => {
    for (const query of [
      "sort=added-desc&tags=cv%2Fx&tagMode=OR",
      "sort=random",
      "sort=added-desc&tags=%40year%2F",
      "sort=added-desc&page=0",
      "",
      "sort=added-desc&group=x",
    ]) {
      const res = await harness.json(`/api/smart-folders/all/works?${query}`);
      assert.equal(res.status, 400, query);
      assert.equal(res.body.error.code, "invalid_request", query);
    }
    const ungrouped = await harness.json("/api/smart-folders/all/works?sort=added-desc&group=x");
    assert.equal(ungrouped.body.error.message, "「すべて」にはグループ分けがありません");
    const missing = await harness.json("/api/smart-folders/sf-nope/works?sort=added-desc");
    assert.equal(missing.status, 404);
  },
);

contract("random は seed を送れば作品一覧を返す", async (harness) => {
  const res = await harness.json<WorksPage>("/api/smart-folders/random/works?sort=random&seed=7");
  assert.equal(res.status, 200);
  assert.equal(res.body.items.length, 3);
});

const groupsLibrary = defineContract({
  works: [
    { key: "a", tags: ["cv/x", "ASMR"] },
    { key: "b", tags: ["cv/y", "ASMR"] },
    { key: "c", tags: ["cv/y", "耳かき"] },
  ],
});

type GroupItems = Array<{ value: string; count: number }>;

interface GroupsParams {
  groupBy?: string;
  tags?: string[];
}

async function groupPairs(harness: ContractHarness, folderId: string, params: GroupsParams) {
  const query = new URLSearchParams({ groupSort: "count-desc" });
  if (params.groupBy) query.set("groupBy", params.groupBy);
  for (const tag of params.tags ?? []) query.append("tags", tag);
  const res = await harness.json<GroupItems>(`/api/smart-folders/${folderId}/groups?${query}`);
  assert.equal(res.status, 200);
  return res.body.map((item) => [item.value, item.count]);
}

groupsLibrary(
  "値一覧は件数の多い順で、同数なら読み→値のバイト順。自身の groupBy でも任意の groupBy でも同じ口で取れる",
  async (harness) => {
    assert.deepEqual(await groupPairs(harness, "by-cv", { groupBy: "prefix:cv" }), [
      ["y", 2],
      ["x", 1],
    ]);
    assert.deepEqual(await groupPairs(harness, "all", { groupBy: "tag" }), [
      ["ASMR", 2],
      ["cv/y", 2],
      ["cv/x", 1],
      ["耳かき", 1],
    ]);
    assert.deepEqual(await groupPairs(harness, "all", { groupBy: "addedYear" }), [
      [String(SEED_YEAR), 3],
    ]);
  },
);

groupsLibrary("値一覧はチップ・@year で母集団を絞る", async (harness) => {
  const year = SEED_YEAR;
  assert.deepEqual(await groupPairs(harness, "all", { groupBy: "tag", tags: ["cv/y"] }), [
    ["cv/y", 2],
    ["ASMR", 1],
    ["耳かき", 1],
  ]);
  assert.deepEqual(await groupPairs(harness, "all", { groupBy: "prefix:cv", tags: ["ASMR"] }), [
    ["x", 1],
    ["y", 1],
  ]);
  assert.deepEqual(
    await groupPairs(harness, "all", { groupBy: "prefix:cv", tags: [`@year/${year}`] }),
    [
      ["y", 2],
      ["x", 1],
    ],
  );
  assert.deepEqual(
    await groupPairs(harness, "all", { groupBy: "tag", tags: [`@year/${year - 1}`] }),
    [],
  );
});

contract("値一覧の要求が契約に合わなければ400、無いスマートフォルダーは404", async (harness) => {
  const bad = await harness.request(
    "/api/smart-folders/all/groups?groupBy=nope&groupSort=count-desc",
  );
  assert.equal(bad.status, 400);
  const missing = await harness.request(
    "/api/smart-folders/sf-nope/groups?groupBy=tag&groupSort=count-desc",
  );
  assert.equal(missing.status, 404);
});
