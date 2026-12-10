// POST /library/works のページングと応答の形を fixture / real の両方で検証。
// 境界は少数の作品と小さな limit で見る。既定 limit だけは件数が要るので、境界の1件を超える作品数で1本だけ検査する。
import assert from "node:assert/strict";
import { WORKS_DEFAULT_PAGE_SIZE, type SortId, type WorksPage } from "@mimimilli/shared";
import { worksPost, type WorksBody } from "./helpers/libraryApi.ts";
import { defineContract, numberedWorks, type ContractHarness } from "./helpers/contractHarness.ts";

const SMALL_TOTAL = 5;
const smallLibrary = defineContract({ works: numberedWorks(SMALL_TOTAL) }, { shared: true });
const defaultLimitLibrary = defineContract(
  { works: numberedWorks(WORKS_DEFAULT_PAGE_SIZE + 1) },
  { shared: true },
);

async function getWorks(
  harness: ContractHarness,
  extra: WorksBody = {},
  sort: SortId = "added-desc",
): Promise<WorksPage> {
  const { status, body } = await harness.json<WorksPage>(...worksPost({ ...extra, sort }));
  assert.equal(status, 200);
  return body;
}

async function allPages(
  harness: ContractHarness,
  sort: SortId,
  extra: WorksBody = {},
): Promise<WorksPage[]> {
  const pages: WorksPage[] = [];
  for (let page = 1; page <= 3; page++) {
    pages.push(await getWorks(harness, { ...extra, limit: 2, page }, sort));
  }
  return pages;
}

smallLibrary(
  "limit=2 の3ページの連結で重複・欠落なく、最終ページは1件で、total は一定",
  async (harness) => {
    const pages = await allPages(harness, "id-asc");

    assert.deepEqual(
      pages.map((page) => page.items.length),
      [2, 2, 1],
    );
    assert.deepEqual(
      pages.map((page) => page.total),
      [SMALL_TOTAL, SMALL_TOTAL, SMALL_TOTAL],
    );
    const ids = pages.flatMap((page) => page.items.map((work) => work.id));
    assert.equal(new Set(ids).size, SMALL_TOTAL);
    assert.deepEqual(
      ids,
      numberedWorks(SMALL_TOTAL).map((work) => harness.workId(work.key)),
    );
  },
);

smallLibrary(
  "added-desc（追加日時が同順位）でも、ページの連結で重複・欠落がない",
  async (harness) => {
    const pages = await allPages(harness, "added-desc");

    const ids = pages.flatMap((page) => page.items.map((work) => work.id));
    assert.equal(ids.length, SMALL_TOTAL);
    assert.equal(new Set(ids).size, SMALL_TOTAL);
  },
);

smallLibrary("random の並びも、seed が同じならページの連結で重複・欠落がない", async (harness) => {
  const pages = await allPages(harness, "random", { seed: 3 });

  const ids = pages.flatMap((page) => page.items.map((work) => work.id));
  assert.equal(ids.length, SMALL_TOTAL);
  assert.equal(new Set(ids).size, SMALL_TOTAL);
});

smallLibrary("limit のみ指定時は page=1 として動作する", async (harness) => {
  const body = await getWorks(harness, { limit: 2 }, "id-asc");

  assert.equal(body.items.length, 2);
  assert.equal(body.total, SMALL_TOTAL);
  assert.equal(body.items[0]!.id, harness.workId("work-0000"));
});

smallLibrary("一覧HTTPレスポンスは軽量DTOの許可キーだけを返す", async (harness) => {
  const body = await getWorks(harness, { limit: 1 });
  const item = body.items[0]!;
  assert.deepEqual(Object.keys(item).sort(), [
    "bookmarked",
    "circleName",
    "cover",
    "dlsite",
    "id",
    "lastCompletedAt",
    "lastPlayedAt",
    "placementKind",
    "relativePath",
    "status",
    "title",
    "totalDurationSec",
    "trackCount",
  ]);
  assert.deepEqual(Object.keys(item.dlsite).sort(), ["rjCode", "status"]);
  assert.equal("physicalPath" in item, false);
  assert.equal("variants" in item, false);
});

smallLibrary("応答は items・stats・total だけで、seed を返さない", async (harness) => {
  const body = await getWorks(harness, { limit: 1 });
  assert.deepEqual(Object.keys(body).sort(), ["items", "stats", "total"]);
  const random = await getWorks(harness, { seed: 7, limit: 1 }, "random");
  assert.deepEqual(Object.keys(random).sort(), ["items", "stats", "total"]);
});

defaultLimitLibrary(
  "limit を省くと既定の件数が1ページ目で、超えた分だけが2ページ目になる",
  async (harness) => {
    const first = await getWorks(harness);
    assert.equal(first.items.length, WORKS_DEFAULT_PAGE_SIZE);
    assert.equal(first.total, WORKS_DEFAULT_PAGE_SIZE + 1);

    const second = await getWorks(harness, { page: 2 });
    assert.equal(second.items.length, 1);
    assert.equal(second.total, WORKS_DEFAULT_PAGE_SIZE + 1);
  },
);
