// ダイアログは、背後に開いている層（メニュー・ポップオーバー）を先に閉じてから開く。層の外を押した操作の処理が、開いたばかりのダイアログを閉じない。
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { assertNoErrors, conditionChips, openApp, trackErrors } from "./support";

const rail = (page: Page) => page.locator(".mll-sidebar");

/** サイドバーのホバーのクイックリストで値を追加する。クイックリスト（ポップオーバー）は開いたままになる */
async function addTagFromQuickList(page: Page) {
  const row = rail(page).getByRole("button", { name: "CV別", exact: true });
  await row.click();
  await page.mouse.move(1200, 600);
  await row.hover();
  await page
    .locator('[data-scope="popover"][data-part="content"]')
    .getByRole("group", { name: "CVの一覧" })
    .getByRole("button", { name: "霧島レイをAND追加" })
    .click();
  await expect(conditionChips(page)).toHaveText(["cv/霧島レイ"]);
  await expect(
    page.locator('[data-scope="popover"][data-part="content"]:not([inert])'),
  ).toHaveCount(1);
}

for (const scenario of [
  { name: "「条件」のモーダル", button: "条件", dialog: "絞り込み" },
  { name: "「別名で保存」のダイアログ", button: "別名で保存", dialog: "検索を保存" },
]) {
  test(`ポップオーバーを開いたまま ${scenario.name}を開いても、閉じずに開いたまま残る`, async ({
    page,
  }) => {
    const tracker = trackErrors(page);
    await openApp(page);
    await addTagFromQuickList(page);

    await page.getByRole("button", { name: scenario.button, exact: true }).click();

    const dialog = page.getByRole("dialog", { name: scenario.dialog });
    await expect(dialog).toBeVisible();
    // 外側の操作の処理が走る時間を置いても、閉じない
    await page.waitForTimeout(600);
    await expect(dialog).toBeVisible();
    await expect(
      page.locator('[data-scope="popover"][data-part="content"]:not([inert])'),
    ).toHaveCount(0);

    assertNoErrors(tracker);
  });
}

test("条件のモーダルから「検索を保存…」で保存のダイアログへ移って Esc で閉じると、フォーカスはモーダルを開いた「条件」ボタンへ戻る", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);

  const open = page.getByRole("button", { name: "条件", exact: true });
  await open.click();
  const modal = page.getByRole("dialog", { name: "絞り込み" });
  await modal
    .getByRole("radiogroup", { name: "お気に入り" })
    .getByRole("radio", { name: "あり" })
    .click();
  await modal.getByRole("button", { name: /保存…$/ }).click();
  await expect(page.getByRole("dialog", { name: "検索を保存" })).toBeVisible();
  await expect(modal).toHaveCount(0);

  await page.keyboard.press("Escape");

  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(open).toBeFocused();

  assertNoErrors(tracker);
});
