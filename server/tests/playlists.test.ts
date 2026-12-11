// /api/playlists 以下の契約（ADR-0053「API」）を fixture / real の両方で検証する。
import assert from "node:assert/strict";
import type {
  ItemRef,
  Playlist,
  PlaylistCreateResult,
  PlaylistDeleted,
  PlaylistDetail,
  PlaylistItemsAddResult,
  PlaylistItemsRemoveResult,
  Work,
} from "@mimimilli/shared";
import { defineContract, type ContractHarness } from "./helpers/contractHarness.ts";

const contract = defineContract({ works: [{ key: "a" }, { key: "b" }, { key: "c" }] });

const MISSING_ID = "00000000-0000-4000-8000-ffffffffffff";

function workRef(harness: ContractHarness, key: string): ItemRef {
  return { kind: "work", workId: harness.workId(key) };
}

async function trackRef(harness: ContractHarness, key: string): Promise<ItemRef> {
  const { status, body } = await harness.json<Work>(`/api/works/${harness.workId(key)}`);
  assert.equal(status, 200);
  return { kind: "track", workId: body.id, trackId: body.variants[0]!.tracks[0]!.id };
}

async function create(harness: ContractHarness, body: object): Promise<PlaylistCreateResult> {
  const res = await harness.send<PlaylistCreateResult>("POST", "/api/playlists", body);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body;
}

async function list(harness: ContractHarness): Promise<Playlist[]> {
  const { status, body } = await harness.json<Playlist[]>("/api/playlists");
  assert.equal(status, 200);
  return body;
}

async function detail(harness: ContractHarness, id: string): Promise<PlaylistDetail> {
  const { status, body } = await harness.json<PlaylistDetail>(`/api/playlists/${id}`);
  assert.equal(status, 200);
  return body;
}

async function add(
  harness: ContractHarness,
  id: string,
  items: ItemRef[],
  before: string | null = null,
): Promise<string[]> {
  const res = await harness.send<PlaylistItemsAddResult>("POST", `/api/playlists/${id}/items`, {
    items,
    before,
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body.itemIds;
}

async function itemIds(harness: ContractHarness, id: string): Promise<string[]> {
  return (await detail(harness, id)).items.map((item) => item.id);
}

const patch = (harness: ContractHarness, id: string, body: unknown) =>
  harness.send<Playlist>("PATCH", `/api/playlists/${id}`, body);

const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

contract("作成・名前の変更・削除と、削除の応答を送り直した取り消し", async (harness) => {
  const empty = await create(harness, { name: " 寝る前 " });
  assert.equal(empty.playlist.name, "寝る前");
  assert.equal(empty.playlist.position, 0);
  assert.equal(empty.playlist.pinned, false);
  assert.equal(empty.playlist.hidden, false);
  assert.equal(empty.playlist.lastAddedAt, null);
  assert.deepEqual(empty.playlist.items, []);
  assert.equal(empty.skippedCount, 0);

  const track = await trackRef(harness, "b");
  const filled = await create(harness, {
    name: "通勤",
    items: [
      workRef(harness, "a"),
      track,
      { kind: "work", workId: MISSING_ID },
      { kind: "track", workId: harness.workId("a"), trackId: "no-such-track" },
      workRef(harness, "a"),
    ],
  });
  assert.equal(filled.skippedCount, 2);
  assert.equal(filled.playlist.position, 1);
  assert.equal(filled.playlist.lastAddedAt, filled.playlist.createdAt);
  assert.deepEqual(
    filled.playlist.items.map((item) => item.ref),
    [workRef(harness, "a"), track, workRef(harness, "a")],
  );
  assert.equal(new Set(filled.playlist.items.map((item) => item.id)).size, 3);
  assert.deepEqual(await detail(harness, filled.playlist.id), filled.playlist);

  const renamed = await patch(harness, empty.playlist.id, { name: "夜" });
  assert.equal(renamed.status, 200);
  assert.equal(renamed.body.name, "夜");

  const third = await create(harness, { name: "三つ目" });
  const deleted = await harness.send<PlaylistDeleted>(
    "DELETE",
    `/api/playlists/${filled.playlist.id}`,
  );
  assert.equal(deleted.status, 200);
  assert.deepEqual(deleted.body, {
    id: filled.playlist.id,
    name: "通勤",
    position: 1,
    pinned: false,
    hidden: false,
    lastAddedAt: filled.playlist.lastAddedAt,
    items: [workRef(harness, "a"), track, workRef(harness, "a")],
  });
  assert.deepEqual(
    (await list(harness)).map((row) => row.id),
    [empty.playlist.id, third.playlist.id],
  );

  const restored = await create(harness, deleted.body);
  assert.equal(restored.playlist.id, filled.playlist.id);
  assert.equal(restored.playlist.position, 1);
  assert.equal(restored.playlist.lastAddedAt, filled.playlist.lastAddedAt);
  assert.deepEqual(
    restored.playlist.items.map((item) => item.ref),
    deleted.body.items,
  );
  assert.deepEqual(
    (await list(harness)).map((row) => [row.id, row.position]),
    [
      [empty.playlist.id, 0],
      [filled.playlist.id, 1],
      [third.playlist.id, 2],
    ],
  );

  assert.equal((await harness.send("POST", "/api/playlists", deleted.body)).status, 409);
});

contract("無い ID は 404、不正な入力は 400", async (harness) => {
  const { playlist } = await create(harness, { name: "ある" });
  assert.equal((await harness.json(`/api/playlists/${MISSING_ID}`)).status, 404);
  assert.equal((await patch(harness, MISSING_ID, { name: "x" })).status, 404);
  assert.equal((await harness.send("DELETE", `/api/playlists/${MISSING_ID}`)).status, 404);
  for (const [path, body] of [
    ["items", { items: [workRef(harness, "a")], before: null }],
    ["items/move", { itemIds: ["x"], before: null }],
    ["items/remove", { itemIds: ["x"] }],
  ] as const) {
    assert.equal(
      (await harness.send("POST", `/api/playlists/${MISSING_ID}/${path}`, body)).status,
      404,
    );
  }

  for (const body of [
    { name: "  " },
    { name: "x", id: "not-a-uuid" },
    { name: "x", items: [{ kind: "file", workId: "w" }] },
    { name: "x", pinned: true, hidden: true },
    { name: "x", extra: 1 },
  ]) {
    assert.equal((await harness.send("POST", "/api/playlists", body)).status, 400);
  }
  for (const body of [{}, { name: "" }, { pinned: true, hidden: true }, { position: 3 }]) {
    assert.equal((await patch(harness, playlist.id, body)).status, 400);
  }
  const items = `/api/playlists/${playlist.id}/items`;
  for (const body of [
    { items: [], before: null },
    { items: [workRef(harness, "a")] },
    { items: [{ kind: "track", workId: harness.workId("a") }], before: null },
  ]) {
    assert.equal((await harness.send("POST", items, body)).status, 400);
  }
  for (const body of [
    { itemIds: [], before: null },
    { itemIds: ["x", "x"], before: null },
  ]) {
    assert.equal((await harness.send("POST", `${items}/move`, body)).status, 400);
  }
  assert.equal((await harness.send("POST", `${items}/remove`, { itemIds: [] })).status, 400);
});

contract("ピン留めと非表示は position を変えず、同時には持たない", async (harness) => {
  const ids: string[] = [];
  for (const name of ["一", "二", "三"]) ids.push((await create(harness, { name })).playlist.id);
  const [one, two, three] = ids as [string, string, string];

  const pinned = await patch(harness, three, { pinned: true });
  assert.equal(pinned.status, 200);
  assert.equal(pinned.body.pinned, true);
  assert.equal(pinned.body.position, 2);

  const hidden = await patch(harness, three, { hidden: true });
  assert.equal(hidden.status, 200);
  assert.deepEqual([hidden.body.hidden, hidden.body.pinned], [true, false]);
  assert.equal((await patch(harness, three, { pinned: true })).status, 409);

  const shown = await patch(harness, three, { hidden: false, pinned: true });
  assert.equal(shown.status, 200);
  assert.deepEqual([shown.body.hidden, shown.body.pinned], [false, true]);

  await patch(harness, two, { hidden: true });
  assert.deepEqual(
    (await list(harness)).map((row) => [row.id, row.position, row.pinned, row.hidden]),
    [
      [one, 0, false, false],
      [two, 1, false, true],
      [three, 2, true, false],
    ],
  );

  const created = await create(harness, { name: "ピン", pinned: true });
  assert.equal(created.playlist.pinned, true);
  assert.equal(created.playlist.position, 3);
});

contract("並べ替えは非表示も含む全件の列で置き換え、過不足は 400", async (harness) => {
  const ids: string[] = [];
  for (const name of ["一", "二", "三", "四"]) {
    ids.push((await create(harness, { name })).playlist.id);
  }
  const [one, two, three, four] = ids as [string, string, string, string];
  await patch(harness, two, { pinned: true });
  await patch(harness, four, { pinned: true });
  await patch(harness, three, { hidden: true });

  // ピン留めの塊（二・四）の中だけを入れ替え、ほかの行の枠はそのまま
  const order = [one, four, three, two];
  const res = await harness.send<Playlist[]>("PUT", "/api/playlists/order", { ids: order });
  assert.equal(res.status, 200);
  assert.deepEqual(
    res.body.map((row) => [row.id, row.position]),
    order.map((id, position) => [id, position]),
  );
  assert.deepEqual(
    (await list(harness)).map((row) => row.id),
    order,
  );

  for (const body of [
    { ids: [one, two, four] },
    { ids: [...order, MISSING_ID] },
    { ids: [one, one, two, three] },
    {},
  ]) {
    assert.equal((await harness.send("PUT", "/api/playlists/order", body)).status, 400);
  }
});

contract(
  "項目は末尾か指定の前へ足し、重ねて足せ、足すたびに最近足した日時が進む",
  async (harness) => {
    const { playlist } = await create(harness, { name: "足す" });
    const track = await trackRef(harness, "b");

    const first = await add(harness, playlist.id, [workRef(harness, "a"), track]);
    const afterFirst = await detail(harness, playlist.id);
    assert.notEqual(afterFirst.lastAddedAt, null);
    assert.deepEqual(
      afterFirst.items.map((item) => item.id),
      first,
    );

    await tick();
    const res = await harness.send<PlaylistItemsAddResult>(
      "POST",
      `/api/playlists/${playlist.id}/items`,
      {
        items: [workRef(harness, "c"), { kind: "work", workId: MISSING_ID }, workRef(harness, "a")],
        before: first[1],
      },
    );
    assert.equal(res.status, 200);
    assert.equal(res.body.skippedCount, 1);
    assert.equal(res.body.itemIds.length, 2);
    const after = await detail(harness, playlist.id);
    assert.deepEqual(
      after.items.map((item) => item.id),
      [first[0], ...res.body.itemIds, first[1]],
    );
    assert.deepEqual(
      after.items.map((item) => item.ref),
      [workRef(harness, "a"), workRef(harness, "c"), workRef(harness, "a"), track],
    );
    assert.ok(after.lastAddedAt! > afterFirst.lastAddedAt!);
    assert.equal(after.items[1]!.addedAt, after.lastAddedAt);

    await tick();
    const skipped = await harness.send<PlaylistItemsAddResult>(
      "POST",
      `/api/playlists/${playlist.id}/items`,
      { items: [{ kind: "work", workId: MISSING_ID }], before: null },
    );
    assert.deepEqual(skipped.body, { itemIds: [], skippedCount: 1 });
    assert.equal((await detail(harness, playlist.id)).lastAddedAt, after.lastAddedAt);

    const gone = await harness.send("POST", `/api/playlists/${playlist.id}/items`, {
      items: [workRef(harness, "a")],
      before: "no-such-item",
    });
    assert.equal(gone.status, 409);
  },
);

contract("移動は「これらをこの項目の前へ」で、今の並びの順を保つ", async (harness) => {
  const { playlist } = await create(harness, { name: "動かす" });
  const [a, b, c, d] = await add(harness, playlist.id, [
    workRef(harness, "a"),
    workRef(harness, "b"),
    workRef(harness, "c"),
    workRef(harness, "a"),
  ]);
  const move = (itemIds: string[], before: string | null) =>
    harness.send("POST", `/api/playlists/${playlist.id}/items/move`, { itemIds, before });

  assert.equal((await move([d!, b!], a!)).status, 204);
  assert.deepEqual(await itemIds(harness, playlist.id), [b, d, a, c]);
  assert.equal((await move([b!], null)).status, 204);
  assert.deepEqual(await itemIds(harness, playlist.id), [d, a, c, b]);

  assert.equal((await move([a!, c!], c!)).status, 400);
  assert.equal((await move([a!, "no-such-item"], null)).status, 409);
  assert.equal((await move([a!], "no-such-item")).status, 409);
  assert.deepEqual(await itemIds(harness, playlist.id), [d, a, c, b]);
});

contract("別のタブで足した項目は、古い一覧からの移動で消えない", async (harness) => {
  const { playlist } = await create(harness, { name: "タブ" });
  const [a, b] = await add(harness, playlist.id, [workRef(harness, "a"), workRef(harness, "b")]);
  const seenByFirstTab = await itemIds(harness, playlist.id);
  assert.deepEqual(seenByFirstTab, [a, b]);

  const [added] = await add(harness, playlist.id, [workRef(harness, "c")]);

  const res = await harness.send("POST", `/api/playlists/${playlist.id}/items/move`, {
    itemIds: [seenByFirstTab[1]],
    before: seenByFirstTab[0],
  });
  assert.equal(res.status, 204);
  assert.deepEqual(await itemIds(harness, playlist.id), [b, a, added]);
});

contract("取り外しは外した項目と次に残った項目を返し、それで元に戻せる", async (harness) => {
  const { playlist } = await create(harness, { name: "外す" });
  const refs = [workRef(harness, "a"), workRef(harness, "b"), workRef(harness, "c")];
  const [a, b, c, d] = await add(harness, playlist.id, [...refs, workRef(harness, "a")]);

  const res = await harness.send<PlaylistItemsRemoveResult>(
    "POST",
    `/api/playlists/${playlist.id}/items/remove`,
    { itemIds: [d!, b!, "no-such-item", a!] },
  );
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.removed, [
    { id: a, ref: refs[0], before: c },
    { id: b, ref: refs[1], before: c },
    { id: d, ref: refs[0], before: null },
  ]);
  assert.deepEqual(await itemIds(harness, playlist.id), [c]);

  await add(harness, playlist.id, [refs[0]!, refs[1]!], c!);
  await add(harness, playlist.id, [refs[0]!], null);
  assert.deepEqual(
    (await detail(harness, playlist.id)).items.map((item) => item.ref),
    [refs[0], refs[1], refs[2], refs[0]],
  );
});

contract("作品の登録解除で、その作品を指す項目がどのプレイリストからも消える", async (harness) => {
  const track = await trackRef(harness, "a");
  const first = await create(harness, {
    name: "一",
    items: [workRef(harness, "a"), workRef(harness, "b"), track, workRef(harness, "c")],
  });
  const second = await create(harness, { name: "二", items: [track] });

  assert.equal((await harness.send("DELETE", `/api/works/${harness.workId("a")}`)).status, 204);

  const after = await detail(harness, first.playlist.id);
  assert.deepEqual(
    after.items.map((item) => item.ref),
    [workRef(harness, "b"), workRef(harness, "c")],
  );
  assert.equal(after.lastAddedAt, first.playlist.lastAddedAt);
  assert.deepEqual((await detail(harness, second.playlist.id)).items, []);

  const bulk = await harness.send("POST", "/api/works/bulk/unregister", {
    ids: [harness.workId("c")],
  });
  assert.equal(bulk.status, 200);
  const [rest] = (await detail(harness, first.playlist.id)).items;
  assert.deepEqual(
    (await detail(harness, first.playlist.id)).items.map((item) => item.ref),
    [workRef(harness, "b")],
  );
  const [moved] = await add(harness, first.playlist.id, [workRef(harness, "b")], rest!.id);
  assert.deepEqual(await itemIds(harness, first.playlist.id), [moved, rest!.id]);
});
