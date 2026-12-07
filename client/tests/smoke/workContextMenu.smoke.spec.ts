import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { assertNoErrors, narrowByPalette, openApp, openPalette, trackErrors } from "./support";

const works = (page: Page) => page.locator("[data-work-id][data-flat-index]");
const selected = (page: Page) => page.locator("[data-work-id].is-on");
const count = (page: Page) => page.locator(".mll-tagband__count.is-selection");
const menu = (page: Page) => page.getByRole("menu");
const toast = (page: Page) => page.locator("[data-scope='toast'][data-part='root']");

async function selectRange(page: Page, to: number) {
  await works(page).nth(0).click();
  await works(page)
    .nth(to)
    .click({ modifiers: ["Shift"] });
}

test("作品の右クリック: 選択中なら選択全体、選択外なら1件に選び直してメニューを開く", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);

  await selectRange(page, 2);
  await works(page).nth(1).click({ button: "right" });
  await expect(menu(page)).toBeVisible();
  await expect(selected(page)).toHaveCount(3);
  await expect(menu(page).getByRole("menuitem", { name: "再生" })).toHaveCount(0);
  await expect(menu(page).getByRole("menuitem", { name: "作品ページを開く" })).toHaveCount(0);
  await expect(menu(page).getByRole("menuitem", { name: "ファイルで開く" })).toHaveCount(0);
  await expect(menu(page).getByRole("menuitem", { name: /登録解除/ })).toContainText("3件");
  await page.keyboard.press("Escape");
  await expect(menu(page)).toHaveCount(0);

  await works(page).nth(5).click({ button: "right" });
  await expect(menu(page)).toBeVisible();
  await expect(selected(page)).toHaveCount(1);
  await expect(works(page).nth(5)).toHaveClass(/is-on/);
  await expect(menu(page).getByRole("menuitem", { name: "再生" })).toBeVisible();
  await expect(menu(page).getByRole("menuitem", { name: "作品ページを開く" })).toBeVisible();
  await menu(page).getByRole("menuitem", { name: "作品ページを開く" }).click();
  await expect(page).toHaveURL(/\/work\//);

  assertNoErrors(tracker);
});

test("1件の右クリックの「ファイルで開く」で、ファイルモードの作品フォルダーの中が開く", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);

  await works(page).nth(5).click({ button: "right" });
  await menu(page).getByRole("menuitem", { name: "ファイルで開く" }).click();
  await expect(page).toHaveURL(/\/files\/[^?]+/);
  expect(new URL(page.url()).searchParams.get("sel")).toBeNull();
  await expect(page.getByRole("button", { name: "ファイルで開く" })).toHaveCount(0);

  assertNoErrors(tracker);
});

test("お気に入りに追加し、トーストの「元に戻す」で操作前に戻る", async ({ page }) => {
  const tracker = trackErrors(page);
  await openApp(page);

  await selectRange(page, 2);
  const favs = page.locator("[data-work-id].is-on .fav");
  const before = await favs.count();
  await works(page).nth(1).click({ button: "right" });
  const item = menu(page).getByRole("menuitem", { name: /お気に入りに追加|お気に入りから外す/ });
  await expect(item).toBeEnabled();
  const adding = (await item.textContent())?.includes("追加") ?? false;
  await item.click();
  await expect(toast(page)).toContainText(/お気に入り/);
  await expect(selected(page)).toHaveCount(3);
  await expect(favs).toHaveCount(adding ? 3 : 0);

  await toast(page).getByRole("button", { name: "元に戻す" }).click();
  await expect(favs).toHaveCount(before);

  assertNoErrors(tracker);
});

test("右クリックのメニューを Esc で閉じても、タグを追加…をキャンセルしても、右クリックした作品へフォーカスが戻る", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);

  await works(page).nth(2).click({ button: "right" });
  await expect(menu(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu(page)).toHaveCount(0);
  await expect(works(page).nth(2)).toBeFocused();

  await works(page).nth(3).click({ button: "right" });
  await menu(page).getByRole("menuitem", { name: "タグを追加…" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(works(page).nth(3)).toBeFocused();

  await selectRange(page, 2);
  await works(page).nth(1).click({ button: "right" });
  await expect(menu(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu(page)).toHaveCount(0);
  await expect(selected(page)).toHaveCount(3);
  await expect(works(page).nth(1)).toBeFocused();

  assertNoErrors(tracker);
});

test("タグを追加…: 候補に付与済みの件数が出て、選ぶと付いて「元に戻す」で変わった分だけ外れる", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);

  const openTagDialog = async (title: string, query: string) => {
    await works(page).nth(0).click({ button: "right" });
    await menu(page).getByRole("menuitem", { name: "タグを追加…" }).click();
    const dialog = page.getByRole("dialog", { name: title });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("combobox").fill(query);
  };

  await selectRange(page, 1);
  await openTagDialog("2件にタグを追加", "smoke-bulk-tag");
  await page.getByRole("option", { name: /smoke-bulk-tag/ }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(toast(page)).toContainText("2件に「smoke-bulk-tag」を付けました");

  await selectRange(page, 2);
  await openTagDialog("3件にタグを追加", "smoke-bulk");
  const option = page.getByRole("option", { name: /smoke-bulk-tag/ });
  await expect(option).toContainText("2件に付与済み");
  await option.click();
  await expect(toast(page)).toContainText("「smoke-bulk-tag」を付けました");
  await expect(toast(page)).not.toContainText("件に");

  await openTagDialog("3件にタグを追加", "smoke-bulk");
  await expect(option).toContainText("全件に付与済み");
  await expect(option).toHaveAttribute("data-disabled", "");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await toast(page).getByRole("button", { name: "元に戻す" }).click();
  await openTagDialog("3件にタグを追加", "smoke-bulk");
  await expect(option).toContainText("2件に付与済み");

  assertNoErrors(tracker);
});

test("Delete キーと登録解除…で確認ダイアログが出て、解除すると一覧から消える", async ({ page }) => {
  const tracker = trackErrors(page);
  await openApp(page);

  await selectRange(page, 1);
  const total = await works(page).count();
  await page.keyboard.press("Delete");
  const dialog = page.getByRole("alertdialog", { name: "2件の作品を登録解除しますか？" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("再生履歴・お気に入り・タグなどのユーザーデータも消えます");
  await dialog.getByRole("button", { name: "キャンセル" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(selected(page)).toHaveCount(2);

  await works(page).nth(0).click({ button: "right" });
  await menu(page)
    .getByRole("menuitem", { name: /登録解除/ })
    .click();
  await page
    .getByRole("alertdialog", { name: "2件の作品を登録解除しますか？" })
    .getByRole("button", { name: "登録解除" })
    .click();
  await expect(toast(page)).toContainText("2件を登録解除しました");
  await expect(toast(page).getByRole("button", { name: "元に戻す" })).toHaveCount(0);
  await expect(works(page)).toHaveCount(total - 2);

  assertNoErrors(tracker);
});

test("1件選択を Delete で登録解除すると、右ペインと ?work= が外れ、フォーカスが隣の行へ移る", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);

  await works(page).nth(1).click();
  await expect(page.locator(".mle-prv")).toBeVisible();
  const id = await works(page).nth(1).getAttribute("data-work-id");
  const nextId = await works(page).nth(2).getAttribute("data-work-id");
  await page.keyboard.press("Delete");
  await page.getByRole("alertdialog").getByRole("button", { name: "登録解除" }).click();
  await expect(toast(page)).toContainText("登録解除しました");
  await expect(page.locator(".mle-prv")).toHaveCount(0);
  expect(new URL(page.url()).searchParams.has("work")).toBe(false);
  await expect(page.locator(`[data-work-id="${nextId}"]`)).toBeFocused();

  // 後始末が先に選択を外すので、その間に右ペインの詳細の取得が解除済みの作品へ飛んで404になる
  assertNoErrors(tracker, [{ status: 404, url: new RegExp(`/api/works/${id}$`) }]);
});

test("一部の登録解除に失敗すると、全件IDの取り直しを経て、選択が失敗した作品だけになる", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);
  // 先頭の1件だけをサーバーへ送って解除し、残りは失敗として返す
  await page.route("**/api/works/bulk/unregister", async (route) => {
    const { ids } = route.request().postDataJSON() as { ids: string[] };
    const [first, ...rest] = ids;
    await route.fetch({ postData: JSON.stringify({ ids: [first] }) });
    await route.fulfill({ json: { deletedIds: [first], failedIds: rest } });
  });

  await selectRange(page, 2);
  const ids = await selected(page).evaluateAll((els) =>
    els.map((el) => el.getAttribute("data-work-id")),
  );
  await page.keyboard.press("Delete");
  await page
    .getByRole("alertdialog", { name: "3件の作品を登録解除しますか？" })
    .getByRole("button", { name: "登録解除" })
    .click();
  await expect(toast(page).filter({ hasText: "2件は登録解除できませんでした" })).toBeVisible();

  await expect(page.locator(`[data-work-id="${ids[0]}"]`)).toHaveCount(0);
  await expect(selected(page)).toHaveCount(2);
  await expect(count(page)).toContainText("2 /");
  await expect(page.locator(`[data-work-id="${ids[1]}"]`)).toHaveClass(/is-on/);
  await expect(page.locator(`[data-work-id="${ids[1]}"]`)).toHaveClass(/is-focused/);
  await expect(page.locator(`[data-work-id="${ids[2]}"]`)).toHaveClass(/is-on/);
  await expect(page.locator(`[data-work-id="${ids[2]}"]`)).not.toHaveClass(/is-focused/);
  await expect(page.locator(`[data-work-id="${ids[1]}"]`)).toBeFocused();

  await page.unroute("**/api/works/bulk/unregister");
  assertNoErrors(tracker);
});

test("登録解除の処理中は、Delete を受けず、メニューの「登録解除…」が無効になる", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/works/bulk/unregister", async (route) => {
    await gate;
    await route.continue();
  });

  await selectRange(page, 1);
  await page.keyboard.press("Delete");
  await page.getByRole("alertdialog").getByRole("button", { name: "登録解除" }).click();

  await page.keyboard.press("Delete");
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await works(page).nth(0).click({ button: "right" });
  await expect(menu(page).getByRole("menuitem", { name: /登録解除/ })).toHaveAttribute(
    "data-disabled",
    "",
  );
  await page.keyboard.press("Escape");

  release();
  await expect(toast(page)).toContainText("2件を登録解除しました");
  await page.unroute("**/api/works/bulk/unregister");
  await expect(works(page)).not.toHaveCount(0);

  assertNoErrors(tracker);
});

test("一覧の背景の右クリック: すべて選択と表示の切り替え。選択は変わらない", async ({ page }) => {
  const tracker = trackErrors(page);
  await openApp(page);

  await works(page).nth(0).click();
  await page.locator("[data-work-list]").click({ button: "right", position: { x: 4, y: 590 } });
  await expect(menu(page)).toBeVisible();
  await expect(selected(page)).toHaveCount(1);
  await expect(menu(page).getByRole("menuitemradio", { name: "リスト" })).toBeChecked();
  await menu(page).getByRole("menuitem", { name: "すべて選択" }).click();
  await expect(count(page)).toHaveText(/^(\d+) \/ \1 件を選択$/);

  await page.locator("[data-work-list]").click({ button: "right", position: { x: 4, y: 590 } });
  await menu(page).getByRole("menuitemradio", { name: "グリッド" }).click();
  await expect(page.locator(".mll-grid-tile").first()).toBeVisible();
  await expect(count(page)).toHaveCount(1);

  assertNoErrors(tracker);
});

test("ブラウザの右クリックメニューを止め、入力欄の上だけ止めない", async ({ page }) => {
  const tracker = trackErrors(page);
  await openApp(page);

  const prevented = (selector: string) =>
    page
      .locator(selector)
      .first()
      .evaluate((el) => {
        const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
        el.dispatchEvent(event);
        return event.defaultPrevented;
      });
  expect(await prevented(".mll-sidebar")).toBe(true);
  expect(await prevented(".mll-tagband")).toBe(true);
  await openPalette(page);
  expect(await prevented(".mll-pal input")).toBe(false);
  await page.keyboard.press("Escape");

  assertNoErrors(tracker);
});

test("背景のメニューは絞り込み中だけ「検索を保存」を出す", async ({ page }) => {
  const tracker = trackErrors(page);
  await openApp(page);

  await page.locator("[data-work-list]").click({ button: "right", position: { x: 4, y: 590 } });
  await expect(menu(page).getByRole("menuitem", { name: "検索を保存" })).toHaveCount(0);
  await page.keyboard.press("Escape");

  await narrowByPalette(page, "a");
  await expect(works(page).first()).toBeVisible();
  await page.locator("[data-work-list]").click({ button: "right", position: { x: 4, y: 590 } });
  await expect(menu(page).getByRole("menuitem", { name: "検索を保存" })).toBeVisible();
  await page.keyboard.press("Escape");

  assertNoErrors(tracker);
});

test("キーボードの contextmenu でフォーカス中の作品の矩形を起点にメニューが開く", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);

  await works(page).nth(1).click();
  await works(page).nth(1).focus();
  // メニューキー・Shift+F10 が起こす contextmenu は、ポインターを伴わない（button 0・pointerType 空）
  await works(page)
    .nth(1)
    .evaluate((el) =>
      el.dispatchEvent(
        new PointerEvent("contextmenu", { bubbles: true, cancelable: true, button: 0 }),
      ),
    );
  await expect(menu(page).getByRole("menuitem", { name: "作品ページを開く" })).toBeVisible();
  const row = await works(page).nth(1).boundingBox();
  const box = await menu(page).boundingBox();
  expect(Math.abs((box?.y ?? 0) - ((row?.y ?? 0) + (row?.height ?? 0) / 2))).toBeLessThan(40);

  assertNoErrors(tracker);
});
