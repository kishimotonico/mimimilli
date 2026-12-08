import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { assertNoErrors, openApp, openPalette, trackErrors } from "./support";

const works = (page: Page) => page.locator("[data-work-id][data-flat-index]");
const selected = (page: Page) => page.locator("[data-work-id].is-on");
const count = (page: Page) => page.locator(".mll-tagband__count.is-selection");

test("リスト: Ctrl+クリックで追加し、Shift+クリックと Shift+矢印で範囲を選び、Esc で解除する", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);

  await works(page).nth(0).click();
  await expect(page.locator(".mle-prv")).toBeVisible();
  await expect(count(page)).toHaveCount(0);

  await works(page)
    .nth(3)
    .click({ modifiers: ["Shift"] });
  await expect(selected(page)).toHaveCount(4);
  await expect(count(page)).toHaveText(/^4 \/ \d+ 件を選択$/);
  await expect(page.locator(".mle-prv")).toHaveCount(0);
  expect(new URL(page.url()).searchParams.has("work")).toBe(false);
  await expect(works(page).nth(3)).toHaveClass(/is-focused/);

  await page.keyboard.press("Shift+ArrowDown");
  await expect(selected(page)).toHaveCount(5);
  await expect(works(page).nth(4)).toHaveClass(/is-focused/);

  await works(page)
    .nth(7)
    .click({ modifiers: ["ControlOrMeta"] });
  await expect(selected(page)).toHaveCount(6);
  await works(page)
    .nth(7)
    .click({ modifiers: ["ControlOrMeta"] });
  await expect(selected(page)).toHaveCount(5);

  await page.keyboard.press("Escape");
  await expect(selected(page)).toHaveCount(0);
  await expect(count(page)).toHaveCount(0);

  assertNoErrors(tracker);
});

test("リスト: 件数横の × と一覧の背景のクリックで解除し、1件に戻すと右ペインが開く", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);

  await works(page).nth(0).click();
  await works(page)
    .nth(2)
    .click({ modifiers: ["Shift"] });
  await expect(selected(page)).toHaveCount(3);
  await page.getByRole("button", { name: "選択を解除" }).click();
  await expect(selected(page)).toHaveCount(0);

  await works(page).nth(0).click();
  await works(page)
    .nth(2)
    .click({ modifiers: ["Shift"] });
  await page.locator("[data-work-list]").click({ position: { x: 4, y: 590 } });
  await expect(selected(page)).toHaveCount(0);

  await works(page).nth(0).click();
  await works(page)
    .nth(1)
    .click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".mle-prv")).toHaveCount(0);
  await works(page)
    .nth(0)
    .click({ modifiers: ["ControlOrMeta"] });
  await expect(selected(page)).toHaveCount(1);
  await expect(page.locator(".mle-prv")).toBeVisible();
  await expect(count(page)).toHaveCount(0);

  assertNoErrors(tracker);
});

test("スマートフォルダーを切り替えると複数選択が解除される", async ({ page }) => {
  const tracker = trackErrors(page);
  await openApp(page);

  await works(page).nth(0).click();
  await works(page)
    .nth(2)
    .click({ modifiers: ["Shift"] });
  await expect(selected(page)).toHaveCount(3);

  const rail = page.locator(".mll-sidebar");
  await rail.getByRole("button", { name: "CV別", exact: true }).click();
  await expect(count(page)).toHaveCount(0);
  await rail.getByRole("button", { name: "すべて", exact: true }).click();
  await expect(works(page).first()).toBeVisible();
  await expect(selected(page)).toHaveCount(0);
  await expect(count(page)).toHaveCount(0);

  assertNoErrors(tracker);
});

test("グリッド: Shift+矢印で範囲が伸び、先端のタイルが見える位置までスクロールする", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);

  await page.getByRole("button", { name: "グリッド" }).click();
  await works(page).nth(0).click();
  for (let i = 0; i < 6; i++) await page.keyboard.press("Shift+ArrowDown");

  await expect(count(page)).toHaveText(/^\d+ \/ \d+ 件を選択$/);
  const cursor = page.locator(".mll-grid-tile.is-on.is-focused");
  await expect(cursor).toHaveCount(1);
  await expect(cursor).toBeInViewport();
  const outline = await cursor
    .locator(".mll-grid-tile__cover")
    .evaluate((el) => getComputedStyle(el).outlineWidth);
  expect(outline).toBe("2px");

  await page.keyboard.press("Escape");
  await expect(selected(page)).toHaveCount(0);

  assertNoErrors(tracker);
});

test("グリッド: タイルのフォーカスリングは行の描画範囲の内側に描かれる", async ({ page }) => {
  const tracker = trackErrors(page);
  await openApp(page);

  await page.getByRole("button", { name: "グリッド" }).click();
  await works(page).nth(0).click();
  await page.keyboard.press("Shift");

  const tile = page.locator(".mll-grid-tile:focus-visible");
  await expect(tile).toHaveCount(1);
  const ring = await tile.evaluate((el) => {
    const s = getComputedStyle(el);
    return { width: s.outlineWidth, offset: parseFloat(s.outlineOffset) };
  });
  expect(ring.width).toBe("2px");
  expect(ring.offset).toBeLessThanOrEqual(0);

  assertNoErrors(tracker);
});

test("Ctrl/Cmd+A でフォーカスが一覧にあるとき全件を選び、検索ボックスでは効かない", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);

  await works(page).nth(1).click();
  await page.keyboard.press("ControlOrMeta+a");
  await expect(count(page)).toHaveText(/^(\d+) \/ \1 件を選択$/);
  await expect(page.locator(".mle-prv")).toHaveCount(0);
  await expect(works(page).nth(1)).toHaveClass(/is-focused/);

  await page.keyboard.press("Escape");
  await expect(count(page)).toHaveCount(0);

  // パレットの入力の中の Ctrl+A は、一覧の全選択にならない
  await openPalette(page);
  await page.keyboard.press("ControlOrMeta+a");
  await expect(count(page)).toHaveCount(0);
  await page.keyboard.press("Escape");

  assertNoErrors(tracker);
});
