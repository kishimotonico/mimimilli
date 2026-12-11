// プレイリストへ足す入口: 「プレイリストに追加 ▸」の子のメニュー・新しいプレイリスト…・検索パレット。ADR-0053。
import type { Page } from "@playwright/test";
import type { Playlist, PlaylistContents } from "@mimimilli/shared";
import { expect, test } from "./fixtures";
import { assertNoErrors, openApp, openPalette, toastItems, trackErrors } from "./support";

const WORK_ID = "RJ501001";
const WORK_TITLE = "夜更けの図書室で囁き朗読";

async function createPlaylist(page: Page, name: string): Promise<Playlist> {
  const res = await page.request.post("/api/playlists", { data: { name } });
  expect(res.status()).toBe(201);
  return ((await res.json()) as { playlist: Playlist }).playlist;
}

async function contentsOf(page: Page, id: string): Promise<PlaylistContents> {
  return (await (await page.request.get(`/api/playlists/${id}`)).json()) as PlaylistContents;
}

const workRow = (page: Page) => page.locator(`[data-work-id="${WORK_ID}"]`);

async function openWorkMenu(page: Page) {
  await workRow(page).click({ button: "right" });
  await page.getByRole("menuitem", { name: "プレイリストに追加" }).hover();
  return page.getByRole("menu", { name: "プレイリストに追加" });
}

test("作品の右クリックの子のメニューから足し、トーストの「元に戻す」で外す", async ({ page }) => {
  const tracker = trackErrors(page);
  const pinned = await createPlaylist(page, "ピン留め");
  await page.request.patch(`/api/playlists/${pinned.id}`, { data: { pinned: true } });
  const older = await createPlaylist(page, "古い");
  const recent = await createPlaylist(page, "最近足した");
  const hidden = await createPlaylist(page, "非表示のもの");
  await page.request.patch(`/api/playlists/${hidden.id}`, { data: { hidden: true } });
  await page.request.post(`/api/playlists/${recent.id}/items`, {
    data: { items: [{ kind: "work", workId: WORK_ID }], before: null },
  });
  await openApp(page);

  const sub = await openWorkMenu(page);
  await expect(sub.getByRole("menuitem")).toHaveText([
    "ピン留め",
    "最近足した",
    "古い",
    "新しいプレイリスト…",
  ]);
  await expect(sub.getByRole("searchbox")).toHaveCount(0);

  await sub.getByRole("menuitem", { name: "古い" }).click();
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(toastItems(page)).toContainText("「古い」に追加しました");
  await expect.poll(async () => (await contentsOf(page, older.id)).items.length).toBe(1);
  expect((await contentsOf(page, older.id)).items[0]!.ref).toEqual({
    kind: "work",
    workId: WORK_ID,
  });

  await toastItems(page).getByRole("button", { name: "元に戻す" }).click();
  await expect.poll(async () => (await contentsOf(page, older.id)).items.length).toBe(0);
  assertNoErrors(tracker);
});

test("右ペインのトラック行の … からトラックを足す", async ({ page }) => {
  const tracker = trackErrors(page);
  const list = await createPlaylist(page, "寝る前");
  await openApp(page);
  await page.getByText(WORK_TITLE, { exact: false }).click();
  const row = page.locator(".mle-prv__trkrow").first();
  await row.hover();
  await row.getByRole("button", { name: "その他の操作" }).click();
  await page.getByRole("menuitem", { name: "プレイリストに追加" }).hover();
  await page.getByRole("menuitem", { name: "寝る前" }).click();

  await expect(toastItems(page)).toContainText("「寝る前」に追加しました");
  await expect.poll(async () => (await contentsOf(page, list.id)).items.length).toBe(1);
  const [item] = (await contentsOf(page, list.id)).items;
  expect(item!.ref).toMatchObject({ kind: "track", workId: WORK_ID });
  assertNoErrors(tracker);
});

test("11件以上では絞り込みの欄が出て、フォーカスが入り、打って Enter で先頭へ足す", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  const lists: Playlist[] = [];
  for (let i = 1; i <= 11; i++)
    lists.push(await createPlaylist(page, i === 5 ? "耳かき" : `枠${i}`));
  await page.request.patch(`/api/playlists/${lists[0]!.id}`, { data: { pinned: true } });
  await openApp(page);

  const sub = await openWorkMenu(page);
  const filter = sub.getByRole("searchbox", { name: "プレイリストを探す" });
  await expect(filter).toBeFocused();
  await page.keyboard.type("ぜんぜん無い");
  await expect(sub.getByText("見つかりません")).toBeVisible();
  await filter.fill("みみ");
  await expect(sub.getByText("見つかりません")).toBeVisible();
  await filter.fill("耳");
  await expect(sub.getByRole("menuitem")).toHaveText(["耳かき", "新しいプレイリスト…"]);
  await page.keyboard.press("Enter");

  await expect(toastItems(page)).toContainText("「耳かき」に追加しました");
  await expect.poll(async () => (await contentsOf(page, lists[4]!.id)).items.length).toBe(1);

  // 続けて足すと、前のトーストは置き換わる。ポインターで乗せた行と先頭の行が同時には光らず、Enter は乗せた行へ効く
  const again = await openWorkMenu(page);
  const searchbox = again.getByRole("searchbox");
  await expect(searchbox).toBeFocused();
  await expect(again.locator("[data-highlighted]")).toHaveCount(1);
  await again.getByRole("menuitem", { name: "枠3" }).hover();
  await expect(again.locator("[data-highlighted]")).toHaveCount(1);
  await expect(again.getByRole("menuitem", { name: "枠3" })).toHaveAttribute(
    "data-highlighted",
    "",
  );
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await contentsOf(page, lists[2]!.id)).items.length).toBe(1);
  await expect(toastItems(page)).toHaveCount(1);

  // ↓ で候補へ移れる
  const third = await openWorkMenu(page);
  await expect(third.getByRole("searchbox")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await contentsOf(page, lists[2]!.id)).items.length).toBe(2);
  assertNoErrors(tracker);
});

test("「新しいプレイリスト…」は名前を聞いて作って足し、画面は移らない", async ({ page }) => {
  const tracker = trackErrors(page);
  await openApp(page);
  const before = new URL(page.url()).pathname;

  const sub = await openWorkMenu(page);
  await expect(sub.getByRole("menuitem")).toHaveText(["新しいプレイリスト…"]);
  await sub.getByRole("menuitem", { name: "新しいプレイリスト…" }).click();
  const dialog = page.getByRole("dialog", { name: "新しいプレイリスト" });
  const name = dialog.getByRole("textbox", { name: "名前" });
  await expect(name).toBeFocused();
  await expect(name).toHaveValue("新しいプレイリスト");
  await page.keyboard.type("雨の日");
  await dialog.getByRole("button", { name: "作成" }).click();

  await expect(dialog).toHaveCount(0);
  await expect(toastItems(page)).toContainText("「雨の日」を作って追加しました");
  expect(new URL(page.url()).pathname).toBe(before);
  const listsOf = async () =>
    (await (await page.request.get("/api/playlists")).json()) as Playlist[];
  const created = (await listsOf()).find((list) => list.name === "雨の日")!;
  expect((await contentsOf(page, created.id)).items).toHaveLength(1);
  const sidebarRow = page.locator('[data-sidebar-section="playlists"]').getByText("雨の日");
  await expect(sidebarRow).toBeVisible();

  // 元に戻すは、作成ごと取り消す
  await toastItems(page).getByRole("button", { name: "元に戻す" }).click();
  await expect.poll(async () => (await listsOf()).length).toBe(0);
  await expect(sidebarRow).toHaveCount(0);
  assertNoErrors(tracker);
});

test("検索パレットはプレイリストを引き、非表示のものも出して、Enter でその画面を開く", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await createPlaylist(page, "寝る前");
  const hidden = await createPlaylist(page, "寝落ち用");
  await page.request.patch(`/api/playlists/${hidden.id}`, { data: { hidden: true } });
  await openApp(page);

  const input = await openPalette(page);
  await expect(input).toHaveAttribute(
    "placeholder",
    "ビュー・プレイリスト・タグ・作品を探す、語で一覧を絞る",
  );
  await expect(page.locator(".mll-pal__h", { hasText: "プレイリスト" })).toHaveCount(0);
  await input.fill("寝");
  const rows = page.locator(".mll-pal__it").filter({ has: page.locator(".mll-pal__label") });
  await expect(page.locator(".mll-pal__h", { hasText: "プレイリスト" })).toBeVisible();
  await expect(rows.filter({ hasText: "寝る前" })).toBeVisible();
  const hiddenRow = rows.filter({ hasText: "寝落ち用" });
  await expect(hiddenRow).toContainText("非表示");

  await hiddenRow.hover();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/playlist/${hidden.id}$`));
  assertNoErrors(tracker);
});

test("複数選択の作品は、選んだ順ではなく一覧の順で入る", async ({ page }) => {
  const tracker = trackErrors(page);
  const list = await createPlaylist(page, "まとめ");
  await openApp(page);
  const rows = page.locator("[data-work-id][data-flat-index]");
  const ids = await rows.evaluateAll((els) => els.map((el) => el.getAttribute("data-work-id")!));
  await rows.nth(2).click();
  await rows.nth(0).click({ modifiers: ["Control"] });

  await rows.nth(0).click({ button: "right" });
  await page.getByRole("menuitem", { name: "プレイリストに追加" }).hover();
  await page.getByRole("menuitem", { name: "まとめ" }).click();

  await expect(toastItems(page)).toContainText("2件を「まとめ」に追加しました");
  await expect
    .poll(async () => (await contentsOf(page, list.id)).items.map((item) => item.ref))
    .toEqual([
      { kind: "work", workId: ids[0] },
      { kind: "work", workId: ids[2] },
    ]);
  assertNoErrors(tracker);
});

test("登録解除の確認は、作品がプレイリストに入っているときだけプレイリストからも外れることを書く", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  const list = await createPlaylist(page, "入れ物");
  await openApp(page);
  const rows = page.locator("[data-work-id][data-flat-index]");
  const ids = await rows.evaluateAll((els) => els.map((el) => el.getAttribute("data-work-id")!));
  await page.request.post(`/api/playlists/${list.id}/items`, {
    data: { items: [{ kind: "work", workId: ids[0] }], before: null },
  });

  for (const [index, expected] of [
    [0, true],
    [1, false],
  ] as const) {
    await rows.nth(index).click({ button: "right" });
    await page.getByRole("menuitem", { name: /登録解除/ }).click();
    const dialog = page.getByRole("alertdialog", { name: /登録解除しますか/ });
    await expect(dialog).toContainText("ユーザーデータも消え");
    if (expected) await expect(dialog).toContainText("プレイリストからも外れます");
    else await expect(dialog).not.toContainText("プレイリスト");
    await dialog.getByRole("button", { name: "キャンセル" }).click();
    await expect(dialog).toHaveCount(0);
  }
  assertNoErrors(tracker);
});
