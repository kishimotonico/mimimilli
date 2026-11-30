import { expect, test } from "./fixtures";
import { assertNoErrors, openApp, trackErrors } from "./support";

test("設定を Esc で閉じると、開いた元の設定ボタンへフォーカスが戻る", async ({ page }) => {
  const tracker = trackErrors(page);
  await openApp(page);
  const opener = page.getByRole("button", { name: "設定", exact: true });
  await opener.click();
  const settings = page.getByRole("dialog", { name: "設定" });
  await expect(settings).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(settings).toHaveCount(0);
  await expect(opener).toBeFocused();
  assertNoErrors(tracker);
});

test("確認ダイアログの backdrop ではフォーカスを失わず、Esc を重ねると一段ずつ閉じて元へ戻る", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);
  const opener = page.getByRole("button", { name: "設定", exact: true });
  await opener.click();
  const settings = page.getByRole("dialog", { name: "設定" });
  await settings.getByRole("button", { name: "prefix「シリーズ」を削除" }).click();
  const confirm = page.getByRole("alertdialog");
  const cancel = confirm.getByRole("button", { name: "キャンセル" });
  await expect(cancel).toBeFocused();

  await page.mouse.click(8, 8);
  await expect(confirm).toBeVisible();
  await expect(cancel).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(confirm).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(settings).toHaveCount(0);
  await expect(opener).toBeFocused();
  assertNoErrors(tracker);
});

test("保護タグの削除を確定して開いた元のチップが消えても、フォーカスはタグ編集のボタンへ戻る", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);
  await page.getByText("ツンデレ後輩との放課後トレーニング", { exact: false }).first().click();
  await page.getByRole("button", { name: "タグを編集" }).click();
  await page.getByRole("button", { name: "タグ「天音かなで」を削除" }).click();
  const confirm = page.getByRole("alertdialog", { name: "保護タグの削除" });
  await confirm.getByRole("button", { name: "削除する" }).click();
  await expect(confirm).toHaveCount(0);
  await expect(page.getByRole("button", { name: "タグ編集を終了" })).toBeFocused();
  assertNoErrors(tracker);
});
