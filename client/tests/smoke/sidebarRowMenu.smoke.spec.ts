// サイドバーのスマートフォルダー行の右クリックメニュー。ADR-0045。
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { assertNoErrors, openApp, trackErrors } from "./support";

const rail = (page: Page) => page.locator('.mll-sidebar [data-sidebar-section="library"]');
const row = (page: Page, name: RegExp) => rail(page).getByRole("button", { name });
const menu = (page: Page) => page.getByRole("menu");

test("行の右クリックで複製…・編集…・削除が出て、「すべて」には削除が出ない", async ({ page }) => {
  const tracker = trackErrors(page);
  await openApp(page);

  await row(page, /^ランダム/).click({ button: "right" });
  await expect(menu(page).getByRole("menuitem")).toHaveText(["複製…", "編集…", "削除"]);
  await expect(page).toHaveURL(/\/library(\/all)?$/);
  await page.keyboard.press("Escape");
  await expect(menu(page)).toHaveCount(0);
  await expect(row(page, /^ランダム/)).toBeFocused();

  await row(page, /^すべて/).click({ button: "right" });
  await expect(menu(page).getByRole("menuitem")).toHaveText(["複製…", "編集…"]);
  await page.keyboard.press("Escape");

  await row(page, /^ランダム/).click({ button: "right" });
  await menu(page).getByRole("menuitem", { name: "編集…" }).click();
  await expect(page.getByRole("dialog").getByLabel("名前")).toHaveValue("ランダム");
  await page.getByRole("dialog").getByRole("button", { name: "キャンセル" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(row(page, /^ランダム/)).toBeFocused();

  await row(page, /^ランダム/).click({ button: "right" });
  await menu(page).getByRole("menuitem", { name: "複製…" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(row(page, /^ランダム/)).toBeFocused();

  assertNoErrors(tracker);
});

test("削除はトーストの「元に戻す」で戻る", async ({ page }) => {
  const tracker = trackErrors(page);
  await openApp(page);

  await row(page, /^最近追加/).click({ button: "right" });
  await menu(page).getByRole("menuitem", { name: "削除" }).click();
  await expect(page.getByText("「最近追加」を削除しました")).toBeVisible();
  await expect(row(page, /^最近追加/)).toHaveCount(0);
  await page.getByRole("button", { name: "元に戻す" }).click();
  await expect(row(page, /^最近追加/)).toBeVisible();

  assertNoErrors(tracker);
});

test("見出し・余白と編集の状態では、アプリのメニューが開かない", async ({ page }) => {
  const tracker = trackErrors(page);
  await openApp(page);

  await rail(page)
    .locator(".mll-sidebar__hd")
    .click({ button: "right", position: { x: 20, y: 8 } });
  await expect(menu(page)).toHaveCount(0);

  await rail(page).getByRole("button", { name: "編集", exact: true }).click();
  await rail(page).locator(".mll-sbrow, [data-edit-row]").first().click({ button: "right" });
  await expect(menu(page)).toHaveCount(0);

  assertNoErrors(tracker);
});
