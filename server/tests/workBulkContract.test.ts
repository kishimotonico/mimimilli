// 作品の一括操作（POST /api/works/bulk/*、POST /api/library/work-ids）を
// real/fixture 両 adapter の HTTP で同じ期待値に通す（ADR-0045）。
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { spyOn } from "bun:test";
import { EMPTY_QUERY, META_FILE_NAME } from "@mimimilli/shared";
import { CatalogWorkRepository } from "../src/adapters/real/catalogWorkRepository.ts";
import * as metaModule from "../src/adapters/real/meta.ts";
import { Scanner } from "../src/adapters/real/scanner.ts";
import { MetaLockTimeoutError } from "../src/errors.ts";
import { nts } from "./helpers/tag.ts";
import { defineContract, type ContractHarness } from "./helpers/contractHarness.ts";
import { postJson, workIdsPost, worksPost } from "./helpers/libraryApi.ts";

const contract = defineContract({
  works: [
    { key: "a", title: "あ", tags: ["x", "y"] },
    { key: "b", title: "い", tags: ["x"] },
    { key: "c", title: "う" },
  ],
});

const ids = (harness: ContractHarness): [string, string, string] => [
  harness.workId("a"),
  harness.workId("b"),
  harness.workId("c"),
];
const MISSING = "00000000-0000-4000-8000-ffffffffffff";

async function tagsOf(harness: ContractHarness, key: string): Promise<string[]> {
  return (await harness.json(`/api/works/${harness.workId(key)}`)).body.tags;
}

contract("work-ids は作品一覧と同じ条件・並びで、件数が total と一致する", async (harness) => {
  const [a, b, c] = ids(harness);
  await harness.send("PATCH", `/api/works/${b}/bookmark`, { bookmarked: true });

  const list = await harness.json(...worksPost({ sort: "title-desc", limit: 1 }));
  assert.equal(list.body.items.length, 1);
  const res = await harness.json(...workIdsPost({ sort: "title-desc" }));
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { ids: [c, b, a], bookmarkedIds: [b] });
  assert.equal(
    res.body.ids.length,
    (await harness.json(...worksPost({ sort: "title-desc" }))).body.total,
  );

  const filtered = await harness.json(
    ...workIdsPost({
      sort: "title-asc",
      query: { ...EMPTY_QUERY, tags: { all: [{ kind: "tag", tag: "y" as never }], none: [] } },
    }),
  );
  assert.deepEqual(filtered.body, { ids: [a], bookmarkedIds: [] });

  const searched = await harness.json(
    ...workIdsPost({
      sort: "title-asc",
      query: { ...EMPTY_QUERY, keyword: [{ text: "い", exclude: false }] },
    }),
  );
  assert.deepEqual(searched.body.ids, [b]);

  const randomList = await harness.json(...worksPost({ sort: "random", seed: 7 }));
  const randomIds = await harness.json(...workIdsPost({ sort: "random", seed: 7 }));
  assert.deepEqual(
    randomIds.body.ids,
    randomList.body.items.map((item: { id: string }) => item.id),
  );

  const pagedIds: string[] = [];
  for (let page = 1; page <= 3; page++) {
    const paged = await harness.json(...worksPost({ sort: "title-asc", limit: 1, page }));
    pagedIds.push(...paged.body.items.map((item: { id: string }) => item.id));
  }
  assert.deepEqual((await harness.json(...workIdsPost({ sort: "title-asc" }))).body.ids, pagedIds);

  assert.equal((await harness.json(...workIdsPost({ sort: "random" }))).status, 400);
  assert.equal(
    (
      await harness.json(
        ...postJson("/api/library/work-ids", { query: EMPTY_QUERY, sort: "title-asc", page: 1 }),
      )
    ).status,
    400,
  );
});

contract("お気に入りの一括設定は値が変わった作品と失敗した作品を返す", async (harness) => {
  const [a, b, c] = ids(harness);
  const set = (bookmarked: boolean, target: string[]) =>
    harness.send("POST", "/api/works/bulk/bookmark", { ids: target, bookmarked });

  assert.deepEqual((await set(true, [a, b])).body, { changedIds: [a, b], failedIds: [] });
  assert.deepEqual((await set(true, [b, c, MISSING])).body, {
    changedIds: [c],
    failedIds: [MISSING],
  });
  assert.equal((await harness.json(`/api/works/${c}`)).body.bookmarked, true);
  assert.deepEqual((await set(false, [a, b, c])).body, { changedIds: [a, b, c], failedIds: [] });
  assert.deepEqual((await set(false, [a])).body, { changedIds: [], failedIds: [] });

  assert.equal((await set(true, [a, a])).status, 400);
});

contract("タグの一括付与・解除は変わった作品だけを返し、付与は末尾に足す", async (harness) => {
  const [a, b, c] = ids(harness);
  const add = (target: string[], tag = "x") =>
    harness.send("POST", "/api/works/bulk/tags/add", { ids: target, tag });
  const remove = (target: string[], tag = "x") =>
    harness.send("POST", "/api/works/bulk/tags/remove", { ids: target, tag });

  assert.deepEqual((await add([a, b, c])).body, {
    changedIds: [c],
    failedIds: [],
    pendingIds: [],
  });
  assert.deepEqual(await tagsOf(harness, "c"), ["x"]);

  assert.deepEqual((await add([a, MISSING], "z")).body, {
    changedIds: [a],
    failedIds: [MISSING],
    pendingIds: [],
  });
  assert.deepEqual(await tagsOf(harness, "a"), ["x", "y", "z"]);

  assert.deepEqual((await remove([a, b, c], "x")).body, {
    changedIds: [a, b, c],
    failedIds: [],
    pendingIds: [],
  });
  assert.deepEqual(await tagsOf(harness, "a"), ["y", "z"]);
  assert.deepEqual((await remove([a, b, c], "x")).body, {
    changedIds: [],
    failedIds: [],
    pendingIds: [],
  });

  assert.equal((await add([a], "@pseudo")).status, 400);
  assert.equal((await add([a], "  ")).status, 400);
});

contract("タグごとの付与件数を対象内だけで数える", async (harness) => {
  const [a, b, c] = ids(harness);
  const count = (target: string[]) =>
    harness.send("POST", "/api/works/bulk/tag-counts", { ids: target });

  assert.deepEqual((await count([a, b, c])).body, { counts: { x: 2, y: 1 } });
  assert.deepEqual((await count([b, c, MISSING])).body, { counts: { x: 1 } });
  assert.deepEqual((await count([])).body, { counts: {} });
});

contract("タグ件数は constructor・__proto__ などの名前でも数えられる", async (harness) => {
  const [a, b] = ids(harness);
  for (const tag of ["constructor", "__proto__"]) {
    for (const target of [a, b]) {
      await harness.send("POST", "/api/works/bulk/tags/add", { ids: [target], tag });
    }
  }
  const { counts } = (await harness.send("POST", "/api/works/bulk/tag-counts", { ids: [a, b] }))
    .body as { counts: Record<string, number> };
  for (const [name, expected] of [
    ["x", 2],
    ["y", 1],
    ["constructor", 2],
    ["__proto__", 2],
  ] as const) {
    assert.ok(Object.hasOwn(counts, name), name);
    assert.equal(counts[name], expected, name);
  }
});

contract("一括の登録解除は解除できた作品と失敗した作品を返す", async (harness) => {
  const [a, b, c] = ids(harness);
  const res = await harness.send("POST", "/api/works/bulk/unregister", { ids: [a, MISSING, b] });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { deletedIds: [a, b], failedIds: [MISSING] });
  assert.equal((await harness.json(`/api/works/${a}`)).status, 404);
  assert.equal((await harness.json(`/api/works/${c}`)).status, 200);
  assert.deepEqual((await harness.json(...workIdsPost({ sort: "title-asc" }))).body.ids, [c]);
});

contract(
  "タグの一括付与は source を読めない作品だけを failedIds にして残りを続ける",
  async (harness) => {
    if (harness.kind !== "real") return;
    const [a, b, c] = ids(harness);
    const { physicalPath } = (await harness.json(`/api/works/${b}/source`)).body;
    writeFileSync(join(physicalPath, META_FILE_NAME), "{ broken");

    const res = await harness.send("POST", "/api/works/bulk/tags/add", {
      ids: [a, b, c],
      tag: "z",
    });

    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { changedIds: [a, c], failedIds: [b], pendingIds: [] });
    assert.deepEqual(await tagsOf(harness, "a"), ["x", "y", "z"]);
  },
);

contract(
  "タグの一括付与は書き込みロックを取れない作品だけを failedIds にして残りを続ける",
  async (harness) => {
    if (harness.kind !== "real") return;
    const [a, b, c] = ids(harness);
    const { physicalPath: lockedFolder } = (await harness.json(`/api/works/${b}/source`)).body;
    const original = metaModule.mutateMetaSource;
    // b の作品情報ファイルだけ、書き込みロックを取れずに時間切れになったことにする
    const spy = spyOn(metaModule, "mutateMetaSource").mockImplementation((metaPath, mutate) => {
      if (metaPath.startsWith(lockedFolder)) throw new MetaLockTimeoutError("mimimilli.json");
      return original(metaPath, mutate);
    });
    try {
      const res = await harness.send("POST", "/api/works/bulk/tags/add", {
        ids: [a, b, c],
        tag: "z",
      });
      assert.equal(res.status, 200);
      assert.deepEqual(res.body, { changedIds: [a, c], failedIds: [b], pendingIds: [] });
    } finally {
      spy.mockRestore();
    }
  },
);

contract(
  "タグの一括付与は一覧への反映が保留になった作品を pendingIds に入れ、changedIds にも含める",
  async (harness) => {
    if (harness.kind !== "real") return;
    const [a, b, c] = ids(harness);
    const spy = spyOn(Scanner.prototype, "projectPreparedBatch").mockImplementation(
      async (prepared: readonly unknown[]) =>
        prepared.map(() => ({ status: "unpublished", reason: "source_changed" }) as never),
    );
    try {
      const res = await harness.send("POST", "/api/works/bulk/tags/add", {
        ids: [a, b, c],
        tag: "z",
      });
      assert.deepEqual(res.body, { changedIds: [a, b, c], failedIds: [], pendingIds: [a, b, c] });
    } finally {
      spy.mockRestore();
    }
    assert.deepEqual((await harness.json(`/api/works/${a}/source`)).body.tags, ["x", "y", "z"]);
  },
);

contract(
  "タグの一括付与が全体の失敗で止まっても、書けた作品は一覧へ反映してから例外を返す",
  async (harness) => {
    if (harness.kind !== "real") return;
    const [a, b, c] = ids(harness);
    const original = CatalogWorkRepository.prototype.getWorkSourceLocation;
    let calls = 0;
    const spy = spyOn(CatalogWorkRepository.prototype, "getWorkSourceLocation").mockImplementation(
      function (this: CatalogWorkRepository, id: string) {
        calls += 1;
        if (calls === 2) throw Object.assign(new Error("disk full"), { code: "ENOSPC" });
        return original.call(this, id);
      },
    );
    try {
      await assert.rejects(harness.adapter.bulkAddWorkTag([a, b, c], nts(["z"])[0]!), /disk full/);
    } finally {
      spy.mockRestore();
    }

    assert.deepEqual(await tagsOf(harness, "a"), ["x", "y", "z"]);
    assert.deepEqual(await tagsOf(harness, "b"), ["x"]);
    const source = await harness.json(`/api/works/${a}/source`);
    assert.deepEqual(source.body.tags, ["x", "y", "z"]);
  },
);

contract(
  "一括の登録解除は、退避の失敗（real/workUnregisterStagingConflict.test.ts）以外の失敗を例外にする",
  async (harness) => {
    if (harness.kind !== "real") return;
    const [, b, c] = ids(harness);
    const original = CatalogWorkRepository.prototype.getWorkDeleteTarget;
    const spy = spyOn(CatalogWorkRepository.prototype, "getWorkDeleteTarget").mockImplementation(
      function (this: CatalogWorkRepository, id: string) {
        if (id === b) throw Object.assign(new Error("ENOSPC"), { code: "ENOSPC" });
        return original.call(this, id);
      },
    );
    try {
      await assert.rejects(harness.adapter.bulkUnregisterWorks([b, c]), /ENOSPC/);
    } finally {
      spy.mockRestore();
    }
    assert.equal((await harness.json(`/api/works/${b}`)).status, 200);
  },
);
