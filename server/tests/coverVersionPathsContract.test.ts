// 同じ作品のカバーの版が、一覧・値一覧・詳細のどの経路でも一致することを real/fixture 両 adapter で縛る。
import assert from "node:assert/strict";
import { defineContract } from "./helpers/contractHarness.ts";
import { groupsPost, worksPost } from "./helpers/libraryApi.ts";

const contract = defineContract({
  works: [
    { key: "cover-a", cover: true, tags: ["タグ"] },
    { key: "cover-b", tags: ["タグ"] },
  ],
});

contract(
  "カバーの版は一覧・値一覧・詳細で一致し、カバーなしは一覧で null・値一覧に出ない",
  async (harness) => {
    const withCover = harness.workId("cover-a");
    const noCover = harness.workId("cover-b");

    const list = await harness.json(...worksPost({ sort: "id-asc" }));
    assert.equal(list.status, 200);
    const listed = new Map<string, { cover: { version: string; dimensions: unknown } | null }>(
      list.body.items.map((item: { id: string }) => [item.id, item]),
    );
    const listedCover = listed.get(withCover)?.cover;
    assert.ok(listedCover);
    assert.deepEqual(listedCover.dimensions, { width: 6, height: 4 });
    assert.equal(listed.get(noCover)?.cover, null);

    const detail = await harness.json(`/api/works/${withCover}`);
    assert.equal(detail.status, 200);
    assert.equal(detail.body.cover.version, listedCover.version);
    assert.equal((await harness.json(`/api/works/${noCover}`)).body.cover, null);

    const groups = await harness.json(...groupsPost({ groupBy: { kind: "tag" } }));
    assert.equal(groups.status, 200);
    const tag = groups.body.items.find((group: { value: string }) => group.value === "タグ");
    assert.equal(tag.count, 2);
    assert.deepEqual(
      tag.covers.map((cover: { workId: string; version: string }) => [cover.workId, cover.version]),
      [[withCover, listedCover.version]],
    );
  },
);
