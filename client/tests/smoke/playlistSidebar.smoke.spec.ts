// サイドバーのプレイリストの節: 作成・畳む・右クリック・非表示・編集の状態・route。ADR-0053。
import type { Page } from "@playwright/test";
import type { Playlist } from "@mimimilli/shared";
import { expect, test } from "./fixtures";
import { assertNoErrors, openApp, toastItems, trackErrors } from "./support";

const rail = (page: Page) => page.locator(".mll-sidebar");
const plSection = (page: Page) => rail(page).locator('[data-sidebar-section="playlists"]');
const libSection = (page: Page) => rail(page).locator('[data-sidebar-section="library"]');
const plRow = (page: Page, name: string) =>
  plSection(page).locator("[data-sidebar-row]").filter({ hasText: name });
const plNames = (page: Page) => plSection(page).locator(".mll-sbrow .nm").allTextContents();
const menu = (page: Page) => page.getByRole("menu");

async function createPlaylist(page: Page, name: string): Promise<Playlist> {
  const res = await page.request.post("/api/playlists", { data: { name } });
  expect(res.status()).toBe(201);
  return ((await res.json()) as { playlist: Playlist }).playlist;
}

async function patchPlaylist(page: Page, id: string, data: Record<string, unknown>) {
  const res = await page.request.patch(`/api/playlists/${id}`, { data });
  expect(res.ok()).toBe(true);
}

test("0件では見出しと＋だけが使え、＋で作って Enter で開くと空の画面になる", async ({ page }) => {
  const tracker = trackErrors(page);
  await openApp(page);
  await expect(
    plSection(page).getByRole("button", { name: "プレイリスト", exact: true }),
  ).toBeVisible();
  await expect(plSection(page).getByRole("button", { name: "編集", exact: true })).toBeDisabled();

  await plSection(page).getByRole("button", { name: "プレイリストを作る" }).click();
  const input = plSection(page).getByRole("textbox", { name: "新しいプレイリストの名前" });
  await expect(input).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(input).toHaveCount(0);

  await plSection(page).getByRole("button", { name: "プレイリストを作る" }).click();
  await page.keyboard.type("寝る前");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/playlist\/[0-9a-f-]+$/);
  await expect(plRow(page, "寝る前")).toHaveAttribute("aria-current", "true");
  await expect(page.getByRole("heading", { name: "寝る前" })).toBeVisible();
  await expect(page.getByText("0 項目")).toBeVisible();
  await expect(page.getByText("サイドバーへのドラッグで足せます")).toBeVisible();
  await expect(page.locator(".mle-crumbs").getByText("プレイリスト").first()).toBeVisible();
  await expect(libSection(page).locator("[aria-current]")).toHaveCount(0);

  // 空のまま外れたらやめる
  await plSection(page).getByRole("button", { name: "プレイリストを作る" }).click();
  await page.locator("body").click({ position: { x: 700, y: 400 } });
  await expect(plSection(page).getByRole("textbox")).toHaveCount(0);
  expect(await plNames(page)).toEqual(["寝る前"]);
  assertNoErrors(tracker);
});

test("見出しを押すと節ごとに畳み、再読み込み後も覚える。畳んでいても＋は節を開く", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await createPlaylist(page, "あ");
  await openApp(page, { clearStorageOnce: true });
  await expect(plRow(page, "あ")).toBeVisible();

  await plSection(page).getByRole("button", { name: "プレイリスト", exact: true }).click();
  await expect(plRow(page, "あ")).toHaveCount(0);
  await expect(libSection(page).locator(".mll-sbrow").first()).toBeVisible();
  await libSection(page).getByRole("button", { name: "ライブラリ", exact: true }).click();
  await expect(libSection(page).locator(".mll-sbrow")).toHaveCount(0);

  await page.reload();
  await expect(
    plSection(page).getByRole("button", { name: "プレイリスト", exact: true }),
  ).toBeVisible();
  await expect(plRow(page, "あ")).toHaveCount(0);
  await expect(libSection(page).locator(".mll-sbrow")).toHaveCount(0);

  await plSection(page).getByRole("button", { name: "プレイリストを作る" }).click();
  await expect(plRow(page, "あ")).toBeVisible();
  await expect(plSection(page).getByRole("textbox")).toBeFocused();
  await page.keyboard.press("Escape");
  assertNoErrors(tracker);
});

test("右クリックでピン留め・名前の変更・非表示にでき、非表示の行のポップオーバーから開く・戻す", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await createPlaylist(page, "あ");
  await createPlaylist(page, "い");
  await createPlaylist(page, "う");
  await openApp(page);
  expect(await plNames(page)).toEqual(["あ", "い", "う"]);

  await plRow(page, "う").click({ button: "right" });
  await expect(menu(page).getByRole("menuitem")).toHaveText([
    "再生",
    "キューに追加",
    "ピン留め",
    "名前を変更",
    "非表示にする",
    "削除",
  ]);
  await menu(page).getByRole("menuitem", { name: "ピン留め" }).click();
  await expect.poll(() => plNames(page)).toEqual(["う", "あ", "い"]);
  await expect(plSection(page).locator("hr")).toHaveCount(1);
  await expect(plRow(page, "う").locator(".pin")).toBeVisible();

  await plRow(page, "う").click({ button: "right" });
  await expect(menu(page).getByRole("menuitem", { name: "ピン留めを外す" })).toBeVisible();
  await page.keyboard.press("Escape");

  // 名前を変更
  await plRow(page, "い").click({ button: "right" });
  await menu(page).getByRole("menuitem", { name: "名前を変更" }).click();
  const input = plSection(page).getByRole("textbox", { name: "「い」の名前" });
  await expect(input).toBeFocused();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type("いろは");
  await page.keyboard.press("Enter");
  await expect(plRow(page, "いろは")).toBeVisible();

  // 非表示にするとピン留めも外れ、トーストは出ない
  await plRow(page, "う").click({ button: "right" });
  await menu(page).getByRole("menuitem", { name: "非表示にする" }).click();
  await expect.poll(() => plNames(page)).toEqual(["あ", "いろは", "非表示"]);
  await expect(plSection(page).locator("hr")).toHaveCount(0);
  await expect(toastItems(page)).toHaveCount(0);

  // 非表示の一覧
  const hiddenRow = plSection(page).getByRole("button", { name: /^非表示/ });
  await hiddenRow.click();
  const pop = page.getByRole("dialog", { name: "非表示のプレイリスト" });
  await expect(pop).toBeVisible();
  await pop.getByRole("button", { name: "う", exact: true }).click();
  await expect(page).toHaveURL(/\/playlist\//);
  await expect(page.locator(".mle-body").getByText("非表示", { exact: true })).toBeVisible();
  await expect(hiddenRow).toHaveAttribute("aria-current", "true");

  // 画面の「表示する」でサイドバーへ戻る。ピン留めには戻らない
  await page.getByRole("button", { name: "表示する", exact: true }).click();
  await expect.poll(() => plNames(page)).toEqual(["あ", "いろは", "う"]);
  await expect(plRow(page, "う")).toHaveAttribute("aria-current", "true");
  await expect(plRow(page, "う").locator(".pin")).toHaveCount(0);

  // ポップオーバーの「表示する」
  await plRow(page, "あ").click({ button: "right" });
  await menu(page).getByRole("menuitem", { name: "非表示にする" }).click();
  await plSection(page)
    .getByRole("button", { name: /^非表示/ })
    .click();
  await page.getByRole("button", { name: "「あ」を表示する" }).click();
  await expect.poll(() => plNames(page)).toEqual(["あ", "いろは", "う"]);
  assertNoErrors(tracker);
});

test("編集の状態で並べ替え・名前の変更・削除でき、削除は元に戻せる。塊はまたげない", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  const a = await createPlaylist(page, "あ");
  await createPlaylist(page, "い");
  const u = await createPlaylist(page, "う");
  const e = await createPlaylist(page, "え");
  await patchPlaylist(page, a.id, { pinned: true });
  await patchPlaylist(page, e.id, { pinned: true });
  await patchPlaylist(page, u.id, { hidden: true });
  await openApp(page);
  expect(await plNames(page)).toEqual(["あ", "え", "い", "非表示"]);

  await plSection(page).getByRole("button", { name: "編集", exact: true }).click();
  const editRow = (name: string) =>
    plSection(page).locator("[data-edit-row]").filter({ hasText: name });
  await expect(plSection(page).getByRole("button", { name: /^非表示/ })).toHaveCount(0);

  // ピン留めの塊の中で並べ替える
  await editRow("え").dragTo(editRow("あ"), { targetPosition: { x: 60, y: 3 } });
  await expect.poll(() => plNames(page)).toEqual(["え", "あ", "い"]);

  // 塊をまたぐ落とし先は受けない
  await editRow("え").dragTo(editRow("い"), { targetPosition: { x: 60, y: 26 } });
  await expect.poll(() => plNames(page)).toEqual(["え", "あ", "い"]);

  // 名前の変更
  await editRow("い").getByRole("button", { name: "「い」の名前を変更" }).click();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type("いぬ");
  await page.keyboard.press("Enter");
  await expect(editRow("いぬ")).toBeVisible();

  // 削除と取り消し
  await editRow("あ").getByRole("button", { name: "「あ」を削除" }).click();
  await expect(toastItems(page).getByText("「あ」を削除しました")).toBeVisible();
  await expect.poll(() => plNames(page)).toEqual(["え", "いぬ"]);
  await toastItems(page).getByRole("button", { name: "元に戻す" }).click();
  await expect.poll(() => plNames(page)).toEqual(["え", "あ", "いぬ"]);
  await plSection(page).getByRole("button", { name: "完了" }).click();

  // 再読み込み後も、並びは非表示の位置を動かさずに保たれる
  await page.reload();
  await expect.poll(() => plNames(page)).toEqual(["え", "あ", "いぬ", "非表示"]);
  const list = (await (await page.request.get("/api/playlists")).json()) as Playlist[];
  expect(list.map((row) => row.name)).toEqual(["え", "いぬ", "う", "あ"]);
  expect(list.find((row) => row.name === "う")?.hidden).toBe(true);
  assertNoErrors(tracker);
});

test("開いているプレイリストを消すと、置き換えでライブラリへ戻り、無い ID の URL も補正される", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  const p = await createPlaylist(page, "あ");
  await openApp(page);
  await plRow(page, "あ").click();
  await expect(page).toHaveURL(new RegExp(`/playlist/${p.id}$`));

  await plSection(page).getByRole("button", { name: "編集", exact: true }).click();
  await plSection(page).getByRole("button", { name: "「あ」を削除" }).click();
  await expect(page).toHaveURL(/\/library\//);
  await plSection(page).getByRole("button", { name: "完了" }).click();

  await page.goto("/playlist/00000000-0000-4000-8000-000000000000");
  await expect(page).toHaveURL(/\/library\//, { timeout: 20_000 });
  assertNoErrors(tracker);
});
