// 追加年は、サーバーのタイムゾーンの1月1日 0:00 で分かれる。HTTP の経路（値一覧・作品一覧）で確かめる。
import assert from "node:assert/strict";
import { test } from "node:test";
import type { LibraryGroupsResponse, WorksPage } from "@mimimilli/shared";
import { createFixtureAdapter } from "../src/adapters/fixture/index.ts";
import { groupsPost, worksPost } from "./helpers/libraryApi.ts";
import { createApp } from "./helpers/testApp.ts";
import { folderFixtureWork, makeWorkSummary } from "./helpers/workTestUtils.ts";

const works = [
  makeWorkSummary({ id: "new-year", addedAt: "2025-12-31T15:30:00.000Z" }),
  makeWorkSummary({ id: "last-moment", addedAt: "2025-12-31T14:59:59.999Z" }),
];

async function yearCounts(timeZone: string): Promise<Array<[string, number]>> {
  const app = createApp(createFixtureAdapter({ works: works.map(folderFixtureWork) }), {
    timeZone,
  });
  const res = await app.request(
    ...groupsPost({ groupBy: { kind: "addedYear" }, groupSort: "name-asc" }),
  );
  assert.equal(res.status, 200);
  return ((await res.json()) as LibraryGroupsResponse).items.map((item) => [
    item.value,
    item.count,
  ]);
}

test("追加年の値一覧: Asia/Tokyo では日本時間の元日 0:30 の追加が新しい年に入る", async () => {
  assert.deepEqual(await yearCounts("Asia/Tokyo"), [
    ["2025", 1],
    ["2026", 1],
  ]);
  assert.deepEqual(await yearCounts("UTC"), [["2025", 2]]);
});

test("追加年を選んだ作品一覧は、Asia/Tokyo で値一覧の件数と同じ作品を返す", async () => {
  const app = createApp(createFixtureAdapter({ works: works.map(folderFixtureWork) }), {
    timeZone: "Asia/Tokyo",
  });
  const res = await app.request(
    ...worksPost({ sort: "id-asc", group: { by: { kind: "addedYear" }, value: "2026" } }),
  );
  assert.equal(res.status, 200);
  const page = (await res.json()) as WorksPage;
  assert.deepEqual(
    page.items.map((item) => item.id),
    ["new-year"],
  );
});
