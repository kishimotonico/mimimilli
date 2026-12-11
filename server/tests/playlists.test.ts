// /api/playlists 以下の契約（ADR-0053「API」）を fixture / real の両方で検証する。
import assert from "node:assert/strict";
import type {
  ItemRef,
  Playlist,
  PlaylistContents,
  PlaylistCreateResult,
  PlaylistDetail,
  PlaylistItemsAddResult,
  PlaylistItemsRemoveResult,
  PlaylistSnapshot,
  Work,
} from "@mimimilli/shared";
import { defineContract, type ContractHarness } from "./helpers/contractHarness.ts";
import { runScan } from "./helpers/scanLibrary.ts";

const contract = defineContract({ works: [{ key: "a" }, { key: "b" }, { key: "c" }] });
const withMissing = defineContract({ works: [{ key: "a" }, { key: "m", missing: true }] });

const MISSING_ID = "00000000-0000-4000-8000-ffffffffffff";

function workRef(harness: ContractHarness, key: string): ItemRef {
  return { kind: "work", workId: harness.workId(key) };
}

async function trackRef(harness: ContractHarness, key: string): Promise<ItemRef> {
  const { status, body } = await harness.json<Work>(`/api/works/${harness.workId(key)}`);
  assert.equal(status, 200);
  return { kind: "track", workId: body.id, trackId: body.variants[0]!.tracks[0]!.id };
}

async function create(
  harness: ContractHarness,
  name: string,
  items?: ItemRef[],
): Promise<PlaylistCreateResult> {
  const res = await harness.send<PlaylistCreateResult>("POST", "/api/playlists", { name, items });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body;
}

async function list(harness: ContractHarness): Promise<Playlist[]> {
  const { status, body } = await harness.json<Playlist[]>("/api/playlists");
  assert.equal(status, 200);
  return body;
}

async function detail(harness: ContractHarness, id: string): Promise<PlaylistContents> {
  const { status, body } = await harness.json<PlaylistContents>(`/api/playlists/${id}`);
  assert.equal(status, 200);
  return body;
}

/** 事実を外した、保存している行と項目の参照 */
async function stored(harness: ContractHarness, id: string): Promise<PlaylistDetail> {
  const { items, ...row } = await detail(harness, id);
  return {
    ...row,
    items: items.map(({ id: itemId, ref, addedAt }) => ({ id: itemId, ref, addedAt })),
  };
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

contract(
  "作成は catalog に無い参照を弾き、入った項目があれば最近足した日時を持つ",
  async (harness) => {
    const empty = await create(harness, " 寝る前 ");
    assert.equal(empty.playlist.name, "寝る前");
    assert.equal(empty.playlist.position, 0);
    assert.equal(empty.playlist.pinned, false);
    assert.equal(empty.playlist.hidden, false);
    assert.equal(empty.playlist.lastAddedAt, null);
    assert.deepEqual(empty.playlist.items, []);
    assert.equal(empty.skippedCount, 0);

    const track = await trackRef(harness, "b");
    const filled = await create(harness, "通勤", [
      workRef(harness, "a"),
      track,
      { kind: "work", workId: MISSING_ID },
      { kind: "track", workId: harness.workId("a"), trackId: "no-such-track" },
      workRef(harness, "a"),
    ]);
    assert.equal(filled.skippedCount, 2);
    assert.equal(filled.playlist.position, 1);
    assert.equal(filled.playlist.lastAddedAt, filled.playlist.createdAt);
    assert.deepEqual(
      filled.playlist.items.map((item) => item.ref),
      [workRef(harness, "a"), track, workRef(harness, "a")],
    );
    assert.equal(new Set(filled.playlist.items.map((item) => item.id)).size, 3);
    assert.deepEqual(await stored(harness, filled.playlist.id), filled.playlist);

    const skippedAll = await create(harness, "全部弾く", [{ kind: "work", workId: MISSING_ID }]);
    assert.equal(skippedAll.skippedCount, 1);
    assert.equal(skippedAll.playlist.lastAddedAt, null);

    const renamed = await patch(harness, empty.playlist.id, { name: "夜" });
    assert.equal(renamed.status, 200);
    assert.equal(renamed.body.name, "夜");
  },
);

contract(
  "削除の取り消しは、日時・項目 ID・catalog に無い項目ごと元の位置へ戻す",
  async (harness) => {
    const first = await create(harness, "一");
    const target = await create(harness, "二", [workRef(harness, "a"), workRef(harness, "b")]);
    const third = await create(harness, "三");
    await patch(harness, target.playlist.id, { pinned: true });

    const deleted = await harness.send<PlaylistSnapshot>(
      "DELETE",
      `/api/playlists/${target.playlist.id}`,
    );
    assert.equal(deleted.status, 200);
    assert.deepEqual(deleted.body, {
      id: target.playlist.id,
      name: "二",
      position: 1,
      pinned: true,
      hidden: false,
      createdAt: target.playlist.createdAt,
      lastAddedAt: target.playlist.lastAddedAt,
      items: target.playlist.items,
    });
    assert.deepEqual(
      (await list(harness)).map((row) => row.id),
      [first.playlist.id, third.playlist.id],
    );

    // catalog を作り直して戻らなかった作品の項目（灰色の行）も戻る
    const gray = {
      id: crypto.randomUUID(),
      ref: { kind: "work", workId: MISSING_ID } as const,
      addedAt: target.playlist.createdAt,
    };
    const snapshot = { ...deleted.body, items: [...deleted.body.items, gray] };
    await tick();
    const restored = await harness.send<PlaylistDetail>("POST", "/api/playlists/restore", snapshot);
    assert.equal(restored.status, 201);
    const { items: _items, ...row } = snapshot;
    assert.deepEqual(restored.body, { ...row, items: snapshot.items });
    assert.deepEqual(await stored(harness, target.playlist.id), restored.body);
    assert.deepEqual(
      (await list(harness)).map((playlist) => [playlist.id, playlist.position]),
      [
        [first.playlist.id, 0],
        [target.playlist.id, 1],
        [third.playlist.id, 2],
      ],
    );

    assert.equal((await harness.send("POST", "/api/playlists/restore", snapshot)).status, 409);
    const reusedItem = { ...snapshot, id: crypto.randomUUID() };
    assert.equal((await harness.send("POST", "/api/playlists/restore", reusedItem)).status, 409);
  },
);

contract("無い ID は 404、不正な入力は 400", async (harness) => {
  const { playlist } = await create(harness, "ある");
  assert.equal((await harness.json(`/api/playlists/${MISSING_ID}`)).status, 404);
  assert.equal((await patch(harness, MISSING_ID, { name: "x" })).status, 404);
  assert.equal((await harness.send("DELETE", `/api/playlists/${MISSING_ID}`)).status, 404);
  const removed = [
    {
      id: crypto.randomUUID(),
      ref: workRef(harness, "a"),
      addedAt: playlist.createdAt,
      before: null,
    },
  ];
  for (const [path, body] of [
    ["items", { items: [workRef(harness, "a")], before: null }],
    ["items/restore", { removed }],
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
    { name: "x", id: crypto.randomUUID() },
    { name: "x", items: [{ kind: "file", workId: "w" }] },
    { name: "x", pinned: true },
  ]) {
    assert.equal((await harness.send("POST", "/api/playlists", body)).status, 400);
  }
  const snapshot = {
    id: crypto.randomUUID(),
    name: "x",
    position: 0,
    pinned: true,
    hidden: true,
    createdAt: playlist.createdAt,
    lastAddedAt: null,
    items: [],
  };
  assert.equal((await harness.send("POST", "/api/playlists/restore", snapshot)).status, 400);
  const { createdAt: _createdAt, ...noCreatedAt } = { ...snapshot, hidden: false };
  assert.equal((await harness.send("POST", "/api/playlists/restore", noCreatedAt)).status, 400);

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
  for (const body of [{ removed: [] }, { removed: [...removed, ...removed] }]) {
    assert.equal((await harness.send("POST", `${items}/restore`, body)).status, 400);
  }
});

contract("ピン留めと非表示は position を変えず、同時には持たない", async (harness) => {
  const ids: string[] = [];
  for (const name of ["一", "二", "三"]) ids.push((await create(harness, name)).playlist.id);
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
});

contract("並べ替えは非表示も含む全件の列で置き換え、過不足は 400", async (harness) => {
  const ids: string[] = [];
  for (const name of ["一", "二", "三", "四"]) ids.push((await create(harness, name)).playlist.id);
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
    const { playlist } = await create(harness, "足す");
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

contract(
  "移動は「これらをこの項目の前へ」で、今の並びの順を保ち、無い項目 ID は飛ばす",
  async (harness) => {
    const { playlist } = await create(harness, "動かす");
    const [a, b, c, d] = await add(harness, playlist.id, [
      workRef(harness, "a"),
      workRef(harness, "b"),
      workRef(harness, "c"),
      workRef(harness, "a"),
    ]);
    const move = (ids: string[], before: string | null) =>
      harness.send("POST", `/api/playlists/${playlist.id}/items/move`, { itemIds: ids, before });

    assert.equal((await move([d!, b!], a!)).status, 204);
    assert.deepEqual(await itemIds(harness, playlist.id), [b, d, a, c]);
    assert.equal((await move([b!], null)).status, 204);
    assert.deepEqual(await itemIds(harness, playlist.id), [d, a, c, b]);
    assert.equal((await move(["no-such-item", a!], d!)).status, 204);
    assert.deepEqual(await itemIds(harness, playlist.id), [a, d, c, b]);
    assert.equal((await move(["no-such-item"], null)).status, 204);
    assert.deepEqual(await itemIds(harness, playlist.id), [a, d, c, b]);

    assert.equal((await move([a!, c!], c!)).status, 400);
    assert.equal((await move([a!], "no-such-item")).status, 409);
    assert.deepEqual(await itemIds(harness, playlist.id), [a, d, c, b]);
  },
);

contract("別のタブで足した項目は、古い一覧からの移動で消えない", async (harness) => {
  const { playlist } = await create(harness, "タブ");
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

contract(
  "外した項目は1回の要求で、項目 ID・日時ごと元の位置へ戻り、最近足した日時は動かない",
  async (harness) => {
    const { playlist } = await create(harness, "外す");
    const refs = [workRef(harness, "a"), workRef(harness, "b"), workRef(harness, "c")];
    const [a, b, c, d] = await add(harness, playlist.id, [...refs, workRef(harness, "a")]);
    const before = await detail(harness, playlist.id);
    const addedAt = before.items[0]!.addedAt;

    const res = await harness.send<PlaylistItemsRemoveResult>(
      "POST",
      `/api/playlists/${playlist.id}/items/remove`,
      { itemIds: [d!, b!, "no-such-item", a!] },
    );
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.removed, [
      { id: a, ref: refs[0], addedAt, before: c },
      { id: b, ref: refs[1], addedAt, before: c },
      { id: d, ref: refs[0], addedAt, before: null },
    ]);
    assert.deepEqual(await itemIds(harness, playlist.id), [c]);

    await tick();
    const restore = (removed: unknown) =>
      harness.send("POST", `/api/playlists/${playlist.id}/items/restore`, { removed });
    assert.equal((await restore(res.body.removed)).status, 204);
    assert.deepEqual(await detail(harness, playlist.id), before);
    assert.equal((await restore(res.body.removed)).status, 409);

    // catalog に無い作品の項目（灰色の行）も確かめずに戻す
    const gray = {
      id: crypto.randomUUID(),
      ref: { kind: "work", workId: MISSING_ID },
      addedAt,
      before: a,
    };
    assert.equal((await restore([gray])).status, 204);
    assert.deepEqual(await itemIds(harness, playlist.id), [gray.id, a, b, c, d]);
  },
);

contract("戻す先の項目が後から外されていたら、末尾へ送った順に戻す", async (harness) => {
  const { playlist } = await create(harness, "後から外す");
  const [a, b, c, d] = await add(harness, playlist.id, [
    workRef(harness, "a"),
    workRef(harness, "b"),
    workRef(harness, "c"),
    workRef(harness, "a"),
  ]);
  const remove = async (ids: string[]) => {
    const res = await harness.send<PlaylistItemsRemoveResult>(
      "POST",
      `/api/playlists/${playlist.id}/items/remove`,
      { itemIds: ids },
    );
    assert.equal(res.status, 200);
    return res.body.removed;
  };

  const first = await remove([a!, b!]);
  assert.deepEqual(
    first.map((item) => item.before),
    [c, c],
  );
  await remove([c!]);

  const res = await harness.send("POST", `/api/playlists/${playlist.id}/items/restore`, {
    removed: first,
  });
  assert.equal(res.status, 204);
  assert.deepEqual(await itemIds(harness, playlist.id), [d, a, b]);
});

contract("作品の登録解除で、その作品を指す項目がどのプレイリストからも消える", async (harness) => {
  const track = await trackRef(harness, "a");
  const first = await create(harness, "一", [
    workRef(harness, "a"),
    workRef(harness, "b"),
    track,
    workRef(harness, "c"),
  ]);
  const second = await create(harness, "二", [track]);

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
  const [added] = await add(harness, first.playlist.id, [workRef(harness, "b")], rest!.id);
  assert.deepEqual(await itemIds(harness, first.playlist.id), [added, rest!.id]);
});

withMissing("missing の作品は足せて項目が残り、missing の一括登録解除で消える", async (harness) => {
  const { playlist } = await create(harness, "行方不明", [
    workRef(harness, "m"),
    workRef(harness, "a"),
  ]);
  assert.deepEqual(
    playlist.items.map((item) => item.ref),
    [workRef(harness, "m"), workRef(harness, "a")],
  );

  await runScan(harness.adapter);
  assert.deepEqual(
    await itemIds(harness, playlist.id),
    playlist.items.map((item) => item.id),
  );

  const res = await harness.send("POST", "/api/works/unregister-missing");
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { deletedCount: 1, failedCount: 0 });
  assert.deepEqual(
    (await detail(harness, playlist.id)).items.map((item) => item.ref),
    [workRef(harness, "a")],
  );
});

const withFacts = defineContract({
  works: [
    { key: "a", title: "あ", cover: true, tags: ["サークル/ほげ"] },
    { key: "m", title: "え", missing: true },
  ],
});

withFacts("GET は項目ごとに作品・トラックの事実と1つの状態を返す", async (harness) => {
  const track = await trackRef(harness, "a");
  assert.equal(track.kind, "track");
  const { body: work } = await harness.json<Work>(`/api/works/${harness.workId("a")}`);
  const trackFacts = work.variants[0]!.tracks[0]!;
  const refs: ItemRef[] = [
    workRef(harness, "a"),
    track,
    { kind: "track", workId: harness.workId("a"), trackId: MISSING_ID },
    workRef(harness, "m"),
    { kind: "track", workId: harness.workId("m"), trackId: MISSING_ID },
    { kind: "work", workId: MISSING_ID },
  ];
  const created = await create(harness, "事実", refs.slice(0, 2));
  const snapshot = {
    ...created.playlist,
    items: refs.map((ref) => ({
      id: crypto.randomUUID(),
      ref,
      addedAt: created.playlist.createdAt,
    })),
  };
  const deleted = await harness.send("DELETE", `/api/playlists/${created.playlist.id}`);
  assert.equal(deleted.status, 200);
  assert.equal((await harness.send("POST", "/api/playlists/restore", snapshot)).status, 201);

  const { items } = await detail(harness, created.playlist.id);
  assert.deepEqual(
    items.map((item) => item.state),
    ["ok", "ok", "track_missing", "work_missing", "work_missing", "unknown_work"],
  );
  const facts = { title: "あ", circleName: "ほげ", coverVersion: work.cover?.version ?? null };
  assert.equal(typeof facts.coverVersion, "string");
  assert.deepEqual(items[0]!.work, facts);
  assert.equal(items[0]!.trackCount, work.variants[0]!.tracks.length);
  assert.equal(items[0]!.durationSec, work.totalDurationSec);
  assert.equal(items[0]!.track, null);
  assert.deepEqual(items[1]!.work, facts);
  assert.deepEqual(items[1]!.track, { title: trackFacts.title, number: 1 });
  assert.equal(items[1]!.durationSec, trackFacts.durationSec);
  assert.equal(items[1]!.trackCount, null);
  assert.equal(items[2]!.work?.title, "あ");
  assert.equal(items[2]!.track, null);
  assert.equal(items[3]!.work?.title, "え");
  assert.equal(items[3]!.work?.coverVersion, null);
  assert.equal(items[4]!.work?.title, "え");
  assert.deepEqual(items[5], {
    id: items[5]!.id,
    ref: refs[5],
    addedAt: created.playlist.createdAt,
    state: "unknown_work",
    work: null,
    trackCount: null,
    durationSec: null,
    track: null,
  });
});

contract(
  "作品を含むプレイリストの数を、作品まるごと・トラックのどちらでも数える",
  async (harness) => {
    const count = async (workKeys: string[]) => {
      const res = await harness.send<{ playlistCount: number }>(
        "POST",
        "/api/playlists/containing",
        {
          workIds: workKeys.map((key) => harness.workId(key)),
        },
      );
      assert.equal(res.status, 200);
      return res.body.playlistCount;
    };
    assert.equal(await count(["a"]), 0);
    await create(harness, "一", [workRef(harness, "a"), workRef(harness, "a")]);
    await create(harness, "二", [await trackRef(harness, "a"), workRef(harness, "b")]);
    await create(harness, "空");
    assert.equal(await count(["a"]), 2);
    assert.equal(await count(["b"]), 1);
    assert.equal(await count(["a", "b"]), 2);
    assert.equal(await count(["c"]), 0);

    assert.equal(
      (await harness.send("POST", "/api/playlists/containing", { workIds: [] })).status,
      400,
    );
  },
);

withMissing(
  "missing の作品を含むプレイリストの数を { missing: true } で引ける",
  async (harness) => {
    const count = async () =>
      (
        await harness.send<{ playlistCount: number }>("POST", "/api/playlists/containing", {
          missing: true,
        })
      ).body.playlistCount;
    await create(harness, "一", [workRef(harness, "a")]);
    assert.equal(await count(), 0);
    await create(harness, "二", [workRef(harness, "m")]);
    await create(harness, "三", [workRef(harness, "m"), workRef(harness, "a")]);
    assert.equal(await count(), 2);
  },
);
