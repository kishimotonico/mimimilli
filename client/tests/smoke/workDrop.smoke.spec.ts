// 作品をサイドバーのお気に入り・タグ1つのフォルダーへドロップして付ける（ADR-0045）
import type { Locator, Page } from "@playwright/test";
import { EMPTY_QUERY } from "@mimimilli/shared";
import { expect, test } from "./fixtures";
import { assertNoErrors, openApp, toastItems, trackErrors } from "./support";

const TAG = "ドロップ確認";
const TAG_FOLDER = "ドロップ先";

const works = (page: Page) => page.locator("[data-work-id][data-flat-index]");
const work = (page: Page, id: string) => page.locator(`[data-work-id="${id}"][data-flat-index]`);
const selected = (page: Page) => page.locator("[data-work-id].is-on");
const sidebarRow = (page: Page, name: string) =>
  page
    .locator(".mll-sidebar [data-sidebar-row]")
    .filter({ has: page.locator(".nm", { hasText: new RegExp(`^${name}$`) }) });

async function createTagFolder(page: Page) {
  const res = await page.request.post("/api/smart-folders", {
    data: {
      name: TAG_FOLDER,
      query: { ...EMPTY_QUERY, tags: { all: [{ kind: "tag", tag: TAG }], none: [] } },
      sort: null,
      groupBy: null,
      groupSort: null,
    },
  });
  expect(res.status()).toBe(201);
}

async function workOf(page: Page, id: string) {
  const res = await page.request.get(`/api/works/${id}`);
  return (await res.json()) as { tags: string[]; bookmarked: boolean };
}

/** ネイティブのドラッグを、途中で止められるように手で動かす */
async function startDrag(page: Page, source: Locator, over: Locator) {
  await source.hover();
  await page.mouse.down();
  const box = (await over.boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + box.height / 2, { steps: 8 });
  await page.mouse.move(box.x + 24, box.y + box.height / 2, { steps: 2 });
}

test("選択中の作品をタグ1つのフォルダーへ落とすと選択全体に付き、元に戻すで外れる", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await createTagFolder(page);
  await openApp(page);
  const target = sidebarRow(page, TAG_FOLDER);
  await expect(target).toBeVisible();

  await works(page).nth(0).click();
  await works(page)
    .nth(1)
    .click({ modifiers: ["ControlOrMeta"] });
  await expect(selected(page)).toHaveCount(2);
  const ids = [
    (await works(page).nth(0).getAttribute("data-work-id"))!,
    (await works(page).nth(1).getAttribute("data-work-id"))!,
  ];

  await startDrag(page, works(page).nth(1), target);
  await expect(target).toHaveClass(/is-work-drop/);
  await expect(target).toHaveClass(/is-work-over/);
  await expect(sidebarRow(page, "お気に入り")).toHaveClass(/is-work-drop/);
  await expect(sidebarRow(page, "お気に入り")).not.toHaveClass(/is-work-over/);
  await expect(sidebarRow(page, "すべて")).toHaveClass(/is-work-dim/);
  await page.mouse.up();

  await expect(toastItems(page).filter({ hasText: `2件に「${TAG}」を付けました` })).toBeVisible();
  await expect(target).not.toHaveClass(/is-work-drop/);
  await expect(selected(page)).toHaveCount(2);
  for (const id of ids) expect((await workOf(page, id)).tags).toContain(TAG);

  await page.getByRole("button", { name: "元に戻す" }).click();
  await expect
    .poll(async () => Promise.all(ids.map(async (id) => (await workOf(page, id)).tags)))
    .toEqual([expect.not.arrayContaining([TAG]), expect.not.arrayContaining([TAG])]);
  assertNoErrors(tracker);
});

test("グリッド: スクロールした先のタイルを掴んでもドロップできる", async ({ page }) => {
  const tracker = trackErrors(page);
  await createTagFolder(page);
  await openApp(page);
  await page.getByRole("button", { name: "グリッド" }).click();
  await expect(page.locator(".mll-grid-tile").first()).toBeVisible();

  await page.locator(".mll-grid-scroll").evaluate((el) => el.scrollTo(0, el.scrollHeight));
  const tile = page.locator(".mll-grid-tile").last();
  await expect(tile).toBeInViewport();
  const id = (await tile.getAttribute("data-work-id"))!;

  await startDrag(page, tile, sidebarRow(page, TAG_FOLDER));
  await page.mouse.up();
  await expect(toastItems(page).filter({ hasText: `「${TAG}」を付けました` })).toBeVisible();
  expect((await workOf(page, id)).tags).toContain(TAG);
  assertNoErrors(tracker);
});

test("選択の外を掴むとその1件だけをお気に入りにし、ドロップ先でない行では何も起きない", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);

  await works(page).nth(0).click();
  await works(page)
    .nth(1)
    .click({ modifiers: ["ControlOrMeta"] });
  // お気に入りでない作品を、選択の外から選ぶ
  const outsideId = (await works(page)
    .filter({ hasNot: page.locator(".fav") })
    .nth(2)
    .getAttribute("data-work-id"))!;
  const outside = work(page, outsideId);
  expect((await workOf(page, outsideId)).bookmarked).toBe(false);

  const all = sidebarRow(page, "すべて");
  await startDrag(page, outside, all);
  await expect(all).not.toHaveClass(/is-work-over/);
  await page.mouse.up();
  await expect(toastItems(page)).toHaveCount(0);

  await startDrag(page, outside, sidebarRow(page, "お気に入り"));
  await page.mouse.up();
  await expect(toastItems(page).filter({ hasText: /^お気に入りに追加しました/ })).toBeVisible();
  expect((await workOf(page, outsideId)).bookmarked).toBe(true);
  await expect(selected(page)).toHaveCount(2);
  await expect(outside).not.toHaveClass(/is-on/);
  assertNoErrors(tracker);
});

async function expectCoverDropAdds(page: Page, cover: Locator) {
  const img = cover.locator("img").first();
  await expect(img).toBeVisible();
  await expect
    .poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0))
    .toBe(true);
  const id = (await cover.evaluate((el) =>
    el.closest("[data-work-id]")!.getAttribute("data-work-id"),
  ))!;
  const target = sidebarRow(page, TAG_FOLDER);
  await startDrag(page, img, target);
  await expect(target).toHaveClass(/is-work-over/);
  await page.mouse.up();
  await expect(toastItems(page).filter({ hasText: `「${TAG}」を付けました` })).toBeVisible();
  expect((await workOf(page, id)).tags).toContain(TAG);
}

test("グリッド: カバー画像の上から掴んでもドロップできる", async ({ page }) => {
  const tracker = trackErrors(page);
  await createTagFolder(page);
  await openApp(page);
  await page.getByRole("button", { name: "グリッド" }).click();
  await expectCoverDropAdds(page, page.locator(".mll-grid-tile__cover").first());
  assertNoErrors(tracker);
});

test("リスト: カバー画像の上から掴んでもドロップできる", async ({ page }) => {
  const tracker = trackErrors(page);
  await createTagFolder(page);
  await openApp(page);
  await expectCoverDropAdds(page, page.locator(".mll-wrow__cv").first());
  assertNoErrors(tracker);
});
