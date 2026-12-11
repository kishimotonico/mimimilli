// サイドバーの編集（並べ替え・追加・編集・削除）。ADR-0041・ADR-0042。
import type { Page } from "@playwright/test";
import { EMPTY_QUERY } from "@mimimilli/shared";
import { expect, test } from "./fixtures";
import { assertNoErrors, failSmartFolderCreate, openApp, toastItems, trackErrors } from "./support";

const rail = (page: Page) => page.locator('.mll-sidebar [data-sidebar-section="library"]');
const folderRow = (page: Page, id: string) => rail(page).locator(`[data-edit-row="${id}"]`);
const rowNames = (page: Page) => rail(page).locator(".mll-sbrow .nm").allTextContents();
const startEditing = (page: Page) =>
  rail(page).getByRole("button", { name: "編集", exact: true }).click();
const dialog = (page: Page) => page.getByRole("dialog");

async function chooseOption(page: Page, label: string, option: string) {
  await dialog(page).getByRole("combobox", { name: label }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
  await expect(page.getByRole("option")).toHaveCount(0);
}

async function createFolder(page: Page, body: Record<string, unknown>): Promise<string> {
  const res = await page.request.post("/api/smart-folders", {
    data: { name: "自作", sort: null, groupBy: null, groupSort: null, ...body },
  });
  expect(res.status()).toBe(201);
  return ((await res.json()) as { id: string }).id;
}

test("編集の状態でドラッグして並べ替えると、再読み込み後もその順になる", async ({ page }) => {
  const tracker = trackErrors(page);
  await openApp(page);
  const before = await rowNames(page);
  await startEditing(page);

  // お気に入りを、ランダムの上半分へ落とす（ランダムの前）
  await folderRow(page, "fav").dragTo(folderRow(page, "random"), {
    targetPosition: { x: 60, y: 3 },
  });
  const expected = before.filter((name) => name !== "お気に入り");
  expected.splice(expected.indexOf("ランダム"), 0, "お気に入り");
  await expect.poll(() => rowNames(page)).toEqual(expected);

  // 下半分なら後ろに入る
  await folderRow(page, "fav").dragTo(folderRow(page, "random"), {
    targetPosition: { x: 60, y: 26 },
  });
  const after = before.filter((name) => name !== "お気に入り");
  after.splice(after.indexOf("ランダム") + 1, 0, "お気に入り");
  await expect.poll(() => rowNames(page)).toEqual(after);

  await page.reload();
  await expect(rail(page)).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => rowNames(page)).toEqual(after);
  assertNoErrors(tracker);
});

test("削除してトーストの「元に戻す」で、同じ位置・同じ URL のまま戻る", async ({ page }) => {
  const tracker = trackErrors(page);
  await openApp(page);
  await rail(page)
    .getByRole("button", { name: /^最近追加/ })
    .click();
  await expect(page).toHaveURL(/\/library\/added$/);
  await rail(page)
    .getByRole("button", { name: /^最近再生/ })
    .click();
  await expect(page).toHaveURL(/\/library\/recent$/);
  const before = await rowNames(page);

  // 開いていない行を消して戻す。履歴に残った URL が同じ行を開く
  await startEditing(page);
  await folderRow(page, "added")
    .getByRole("button", { name: /を削除$/ })
    .click();
  await expect(page.getByText("「最近追加」を削除しました")).toBeVisible();
  await expect(folderRow(page, "added")).toHaveCount(0);
  await page.getByRole("button", { name: "元に戻す" }).click();
  await expect(folderRow(page, "added")).toBeVisible();
  await expect.poll(() => rowNames(page)).toEqual(before);
  await rail(page).getByRole("button", { name: "完了" }).click();
  await page.goBack();
  await expect(page).toHaveURL(/\/library\/added$/);
  await expect(rail(page).getByRole("button", { name: /^最近追加/ })).toHaveAttribute(
    "aria-current",
    "true",
  );

  // 開いている行を消すと、置き換えで /library/all へ移る
  await startEditing(page);
  await folderRow(page, "added")
    .getByRole("button", { name: /を削除$/ })
    .click();
  await expect(page).toHaveURL(/\/library\/all$/);
  await expect(folderRow(page, "all")).toBeVisible();
  await page.getByRole("button", { name: "元に戻す" }).click();
  await expect.poll(() => rowNames(page)).toEqual(before);
  assertNoErrors(tracker);
});

test("エラーのトーストが出たままでも、削除の「元に戻す」が並んで出て、押すと戻る", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);
  await failSmartFolderCreate(page);

  await rail(page).getByRole("button", { name: "追加", exact: true }).click();
  await page.getByRole("menu").getByRole("menuitem", { name: "シリーズ別" }).click();
  await expect(toastItems(page).getByText("「シリーズ別」を追加できませんでした")).toBeVisible();

  await page.unroute("**/api/smart-folders");
  await startEditing(page);
  await folderRow(page, "added")
    .getByRole("button", { name: /を削除$/ })
    .click();
  await expect(toastItems(page)).toHaveCount(2);
  await expect(toastItems(page).getByText("「最近追加」を削除しました")).toBeVisible();
  await expect(toastItems(page).getByText("「シリーズ別」を追加できませんでした")).toBeVisible();

  await toastItems(page).getByRole("button", { name: "元に戻す" }).click();
  await expect(folderRow(page, "added")).toBeVisible();
  await expect(toastItems(page)).toHaveCount(1);
  expect(tracker.pageErrors).toEqual([]);
});

test("＋メニュー: 既定から追加・グループ分けの追加・複製", async ({ page }) => {
  const tracker = trackErrors(page);
  await openApp(page);

  // 既定から追加（最初に入らない既定が候補に出る）
  await rail(page).getByRole("button", { name: "追加", exact: true }).click();
  await page.getByRole("menu").getByRole("menuitem", { name: "シリーズ別" }).click();
  await expect(page).toHaveURL(/\/library\/by-series$/);
  await expect(folderRow(page, "by-series")).toHaveCount(0);
  await expect(rail(page).getByRole("button", { name: /^シリーズ別/ })).toHaveAttribute(
    "aria-current",
    "true",
  );

  // 消した既定も候補に出る
  await startEditing(page);
  await folderRow(page, "by-year").getByRole("button", { name: "削除" }).click();
  await rail(page).getByRole("button", { name: "完了" }).click();
  await rail(page).getByRole("button", { name: "追加", exact: true }).click();
  await expect(page.getByRole("menu").getByRole("menuitem", { name: "追加年別" })).toBeVisible();
  await page.keyboard.press("Escape");

  // グループ分けを追加
  await rail(page).getByRole("button", { name: "追加", exact: true }).click();
  await page.getByRole("menu").getByRole("menuitem", { name: "グループ分けを追加" }).click();
  await expect(dialog(page).getByText("グループ分けを追加", { exact: true })).toBeVisible();
  await dialog(page).getByLabel("名前").fill("作曲者別");
  await chooseOption(page, "グループ分け", "タグ");
  await dialog(page).getByRole("button", { name: "保存" }).click();
  await expect(page).toHaveURL(/\/library\/sf-[0-9a-f-]+$/);
  await expect(rail(page).getByRole("button", { name: /^作曲者別/ })).toHaveAttribute(
    "aria-current",
    "true",
  );

  // 絞り込みが無いとき、今のスマートフォルダーを複製（既定の並びを写す）
  await rail(page)
    .getByRole("button", { name: /^ランダム/ })
    .click();
  await rail(page).getByRole("button", { name: "追加", exact: true }).click();
  await expect(page.getByRole("menu").getByRole("menuitem", { name: /を複製$/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await rail(page)
    .getByRole("button", { name: /^ランダム/ })
    .click({ button: "right" });
  await page.getByRole("menu").getByRole("menuitem", { name: "複製…" }).click();
  await expect(dialog(page).getByLabel("名前")).toHaveValue("ランダム（コピー）");
  await expect(dialog(page).getByRole("combobox", { name: "既定のソート" })).toHaveText("ランダム");
  await dialog(page).getByRole("button", { name: "保存" }).click();
  await expect(rail(page).getByRole("button", { name: /^ランダム（コピー）/ })).toHaveAttribute(
    "aria-current",
    "true",
  );
  await expect(
    page
      .locator(".mll-results")
      .getByRole("button", { name: /を選択、Enterで再生$/ })
      .first(),
  ).toBeVisible();
  assertNoErrors(tracker);
});

test("編集のダイアログ: 自作の条件を × で外すと件数が変わり、まとまりは1行で外れる", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  const id = await createFolder(page, {
    name: "絞った",
    query: {
      ...EMPTY_QUERY,
      bookmarked: true,
      duration: { minMin: 120, maxMin: null },
      extra: { type: "or", children: [{ type: "hasError" }, { type: "bookmarked" }] },
    },
  });
  await openApp(page);
  const row = folderRow(page, id);
  await startEditing(page);
  await row.getByRole("button", { name: /を編集$/ }).click();
  await expect(dialog(page).getByText("「絞った」を編集")).toBeVisible();
  // 全種類の行が並び、値のある行だけ右端に × が出る。条件式は読み取りの「そのほか」の行
  await expect(dialog(page).locator(".mll-qf__extra")).toHaveText(
    /エラー: あり or お気に入り: あり/,
  );
  await expect(dialog(page).locator(".mll-qf__clear")).toHaveCount(3);

  await dialog(page).getByRole("button", { name: "そのほかを外す" }).click();
  // 長さと条件式を外し、お気に入りだけを残す（件数は 4）
  await dialog(page).getByRole("button", { name: "長さを外す" }).click();
  await expect(dialog(page).locator(".mll-qf__clear")).toHaveCount(1);
  await dialog(page).getByRole("button", { name: "保存" }).click();
  await expect(dialog(page)).toHaveCount(0);
  await rail(page).getByRole("button", { name: "完了" }).click();
  await expect(
    rail(page)
      .getByRole("button", { name: /^絞った/ })
      .locator(".ct"),
  ).toHaveText("4");
  assertNoErrors(tracker);
});

test("既定のスマートフォルダーの条件とグループ分けを変えて保存でき、グループ分けの行として開ける", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);
  await startEditing(page);
  await folderRow(page, "fav")
    .getByRole("button", { name: /を編集$/ })
    .click();
  await dialog(page).getByRole("button", { name: "お気に入りを外す" }).click();
  await chooseOption(page, "グループ分け", "タグ");
  await dialog(page).getByRole("button", { name: "保存" }).click();
  await expect(dialog(page)).toHaveCount(0);
  await rail(page).getByRole("button", { name: "完了" }).click();
  await expect(rail(page).getByRole("button", { name: /^お気に入り/ })).toHaveAttribute(
    "aria-expanded",
    "false",
  );
  assertNoErrors(tracker);
});

test("「すべて」だけ編集が限られ、既定は自作と同じに編集できる", async ({ page }) => {
  const tracker = trackErrors(page);
  await openApp(page);
  await startEditing(page);

  // 既定のもの: 自作と同じく条件もグループ分けも変えられる
  await folderRow(page, "fav")
    .getByRole("button", { name: /を編集$/ })
    .click();
  await expect(dialog(page).locator(".mll-qf__clear")).toHaveCount(1);
  await expect(dialog(page).getByRole("button", { name: "お気に入りを外す" })).toBeEnabled();
  await expect(dialog(page).getByLabel("名前")).toBeEnabled();
  await expect(dialog(page).getByRole("combobox", { name: "グループ分け" })).toBeEnabled();
  await dialog(page).getByRole("button", { name: "キャンセル" }).click();

  // 「すべて」: 名前・グループ分けは変えられず、削除もできない。並びは「既定なし（引き継ぐ）」も選べる
  await folderRow(page, "all")
    .getByRole("button", { name: /を編集$/ })
    .click();
  await expect(dialog(page).getByLabel("名前")).toBeDisabled();
  // 条件の行も無効（＋タグ・キーワードの入力は disabled、外す × は出ない）
  await expect(dialog(page).getByRole("button", { name: "＋タグ" })).toBeDisabled();
  await expect(dialog(page).getByLabel("キーワード", { exact: true })).toBeDisabled();
  await expect(dialog(page).locator(".mll-qf__clear")).toHaveCount(0);
  await expect(dialog(page).getByRole("combobox", { name: "グループ分け" })).toBeDisabled();
  await dialog(page).getByRole("combobox", { name: "既定のソート" }).click();
  await expect(page.getByRole("option", { name: "追加日（新しい順）" })).toBeVisible();
  await expect(page.getByRole("option", { name: /^既定なし/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("option")).toHaveCount(0);
  await dialog(page).getByRole("button", { name: "キャンセル" }).click();
  await expect(folderRow(page, "all").getByRole("button", { name: "削除" })).toHaveCount(0);
  assertNoErrors(tracker);
});
