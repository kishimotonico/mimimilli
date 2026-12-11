// プレイリストの画面の中の、選んで外す・元に戻す・並べ替え。ADR-0053。
import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { assertNoErrors, openApp, trackErrors } from "./support";

const WHOLE = "RJ501003";
const TRACK_WORK = "RJ501002";
const OTHER_TRACK_WORK = "RJ501004";
const MISSING = "RJ501010";

interface FixtureWork {
  variants: Array<{ id: string; tracks: Array<{ id: string }> }>;
  defaultVariantId: string;
}

async function trackIds(page: Page, workId: string) {
  const work = (await (await page.request.get(`/api/works/${workId}`)).json()) as FixtureWork;
  return work.variants.find((variant) => variant.id === work.defaultVariantId)!.tracks;
}

/** 6項目（3番目と6番目が再生できない）のプレイリストを作り、項目 ID を並びの順で返す */
async function seed(page: Page, name = "寝る前") {
  const trackWork = await trackIds(page, TRACK_WORK);
  const otherWork = await trackIds(page, OTHER_TRACK_WORK);
  const res = await page.request.post("/api/playlists", {
    data: {
      name,
      items: [
        { kind: "work", workId: WHOLE },
        { kind: "track", workId: TRACK_WORK, trackId: trackWork[0]!.id },
        { kind: "work", workId: MISSING },
        { kind: "track", workId: OTHER_TRACK_WORK, trackId: otherWork[1]!.id },
        { kind: "track", workId: TRACK_WORK, trackId: trackWork[1]!.id },
        { kind: "work", workId: MISSING },
      ],
    },
  });
  expect(res.status()).toBe(201);
  const { playlist } = (await res.json()) as { playlist: { id: string } };
  return { id: playlist.id, ids: await serverIds(page, playlist.id) };
}

async function serverIds(page: Page, playlistId: string) {
  const res = await page.request.get(`/api/playlists/${playlistId}`);
  const body = (await res.json()) as { items: Array<{ id: string }> };
  return body.items.map((item) => item.id);
}

const sidebarRow = (page: Page, name: string) =>
  page.locator(".mll-sidebar [data-sidebar-row]").filter({ hasText: name });
const rows = (page: Page) => page.locator("[data-playlist-list] [data-item-id]");
const row = (page: Page, index: number) => rows(page).nth(index);
const menu = (page: Page) => page.getByRole("menu");
const selectedRows = (page: Page) => page.locator("[data-playlist-list] .is-on");
const toast = (page: Page) => page.getByRole("button", { name: "元に戻す" });
const domIds = (page: Page) =>
  rows(page).evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-item-id")));

async function openPlaylistPage(page: Page, name = "寝る前") {
  await openApp(page);
  await sidebarRow(page, name).click();
  await expect(page.getByRole("heading", { name })).toBeVisible();
}

async function dragRowTo(page: Page, source: Locator, x: number, y: number) {
  await source.hover();
  await page.mouse.down();
  await page.mouse.move(x, y, { steps: 10 });
  await page.mouse.move(x + 2, y, { steps: 2 });
}

test("複数選択して右クリックから外し、元に戻すと元の位置へ戻る。次の行が選ばれる", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  const { id, ids } = await seed(page);
  await openPlaylistPage(page);

  await row(page, 1).click();
  await row(page, 3).click({ modifiers: ["ControlOrMeta"] });
  await row(page, 3).click({ button: "right" });
  const remove = menu(page).getByRole("menuitem", { name: /プレイリストから外す/ });
  await expect(remove).toContainText("2件");
  await remove.click();

  await expect(rows(page)).toHaveCount(4);
  await expect.poll(() => serverIds(page, id)).toEqual([ids[0], ids[2], ids[4], ids[5]]);
  await expect(page.getByText("2 件を外しました")).toBeVisible();
  // 外した最後の行（4番目）の次の行が選ばれ、フォーカスされる
  await expect(selectedRows(page)).toHaveCount(1);
  await expect(page.locator(`[data-item-id="${ids[4]}"]`)).toHaveClass(/is-on/);
  await expect(page.locator(`[data-item-id="${ids[4]}"]`)).toBeFocused();

  await toast(page).click();
  await expect(rows(page)).toHaveCount(6);
  expect(await serverIds(page, id)).toEqual(ids);
  await expect(selectedRows(page)).toHaveCount(2);
  await expect(page.locator(`[data-item-id="${ids[1]}"]`)).toHaveClass(/is-on/);
  await expect(page.locator(`[data-item-id="${ids[3]}"]`)).toHaveClass(/is-on/);
  assertNoErrors(tracker);
});

test("行の … から1件外すと題つきのトーストが出る。複数選択の中の行の … は選択全体が対象", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  const { id, ids } = await seed(page);
  await openPlaylistPage(page);

  await row(page, 0).hover();
  await row(page, 0).getByRole("button", { name: "その他の操作" }).click();
  await menu(page).getByRole("menuitem", { name: "プレイリストから外す" }).click();
  await expect.poll(() => serverIds(page, id)).toEqual(ids.slice(1));
  await expect(page.getByText(/を外しました/)).toBeVisible();

  await row(page, 0).click();
  await row(page, 1).click({ modifiers: ["Shift"] });
  await row(page, 1).hover();
  await row(page, 1).getByRole("button", { name: "その他の操作" }).click();
  await expect(menu(page).getByRole("menuitem", { name: /プレイリストから外す/ })).toContainText(
    "2件",
  );
  await page.keyboard.press("Escape");
  assertNoErrors(tracker);
});

test("Delete で選択を外し、最後の行を外すと手前の行が選ばれる", async ({ page }) => {
  const tracker = trackErrors(page);
  const { id, ids } = await seed(page);
  await openPlaylistPage(page);

  await row(page, 4).click();
  await row(page, 5).click({ modifiers: ["Shift"] });
  await page.keyboard.press("Delete");
  await expect(rows(page)).toHaveCount(4);
  await expect.poll(() => serverIds(page, id)).toEqual(ids.slice(0, 4));
  await expect(page.locator(`[data-item-id="${ids[3]}"]`)).toHaveClass(/is-on/);
  await expect(page.locator(`[data-item-id="${ids[3]}"]`)).toBeFocused();

  await page.keyboard.press("Delete");
  await expect.poll(() => serverIds(page, id)).toEqual(ids.slice(0, 3));
  await expect(page.locator(`[data-item-id="${ids[2]}"]`)).toBeFocused();
  assertNoErrors(tracker);
});

test("見出しの … から再生できない項目を件数つきで外し、元に戻せる。0件なら無効", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  const { id, ids } = await seed(page);
  await openPlaylistPage(page);

  const more = page.getByRole("main").getByRole("button", { name: "その他", exact: true });
  await more.click();
  const item = menu(page).getByRole("menuitem", { name: /再生できない項目を外す/ });
  await expect(item).toContainText("2件");
  await item.click();
  await expect(rows(page)).toHaveCount(4);
  await expect(page.getByText("再生できない 2 件を外しました")).toBeVisible();
  expect(await serverIds(page, id)).toEqual([ids[0], ids[1], ids[3], ids[4]]);

  await more.click();
  await expect(menu(page).getByRole("menuitem", { name: /再生できない項目を外す/ })).toBeDisabled();
  await page.keyboard.press("Escape");

  await toast(page).click();
  await expect(rows(page)).toHaveCount(6);
  expect(await serverIds(page, id)).toEqual(ids);
  await expect(selectedRows(page)).toHaveCount(2);
  await expect(page.locator(`[data-item-id="${ids[2]}"]`)).toHaveClass(/is-on/);
  await expect(page.locator(`[data-item-id="${ids[5]}"]`)).toHaveClass(/is-on/);
  assertNoErrors(tracker);
});

test("全部外して空の表示になっても、元に戻すと戻した項目が選ばれる", async ({ page }) => {
  const tracker = trackErrors(page);
  const { id, ids } = await seed(page);
  await openPlaylistPage(page);

  await row(page, 0).click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Delete");
  await expect(rows(page)).toHaveCount(0);
  await expect(page.getByText("メニューの「プレイリストに追加」")).toBeVisible();

  await toast(page).click();
  await expect(rows(page)).toHaveCount(6);
  expect(await serverIds(page, id)).toEqual(ids);
  await expect(selectedRows(page)).toHaveCount(6);
  assertNoErrors(tracker);
});

test("フォーカスのある行が選択の外なら、Delete はその行だけを外す", async ({ page }) => {
  const tracker = trackErrors(page);
  const { id, ids } = await seed(page);
  await openPlaylistPage(page);

  await row(page, 0).click();
  await row(page, 1).click({ modifiers: ["ControlOrMeta"] });
  await row(page, 3).click({ modifiers: ["ControlOrMeta"] });
  await row(page, 3).click({ modifiers: ["ControlOrMeta"] });
  await expect(row(page, 3)).not.toHaveClass(/is-on/);
  await expect(row(page, 3)).toBeFocused();
  await page.keyboard.press("Delete");
  await expect.poll(() => serverIds(page, id)).toEqual([ids[0], ids[1], ids[2], ids[4], ids[5]]);
  assertNoErrors(tracker);
});

test("見出しの … から外したものを元に戻すと、戻した項目が選ばれる", async ({ page }) => {
  const tracker = trackErrors(page);
  const { ids } = await seed(page);
  await openPlaylistPage(page);

  await page.getByRole("main").getByRole("button", { name: "その他", exact: true }).click();
  await menu(page)
    .getByRole("menuitem", { name: /再生できない項目を外す/ })
    .click();
  await expect(rows(page)).toHaveCount(4);
  await toast(page).click();
  await expect(rows(page)).toHaveCount(6);
  await expect(selectedRows(page)).toHaveCount(2);
  await expect(page.locator(`[data-item-id="${ids[2]}"]`)).toHaveClass(/is-on/);
  assertNoErrors(tracker);
});

test("同じ作品のトラックを2行運んでも、プレビューでエラーが出ない", async ({ page }) => {
  const tracker = trackErrors(page);
  const { id, ids } = await seed(page);
  await openPlaylistPage(page);

  await row(page, 1).click();
  await row(page, 4).click({ modifiers: ["ControlOrMeta"] });
  const target = (await row(page, 0).boundingBox())!;
  await dragRowTo(page, row(page, 4), target.x + 300, target.y + 4);
  await page.mouse.up();
  const expected = [ids[1], ids[4], ids[0], ids[2], ids[3], ids[5]];
  await expect.poll(() => serverIds(page, id)).toEqual(expected);
  assertNoErrors(tracker);
});

test("選択した複数行を掴んで別の行の前へ運ぶと、並びの順を保って動き、APIの並びも変わる", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  const { id, ids } = await seed(page);
  await openPlaylistPage(page);

  await row(page, 3).click();
  await row(page, 4).click({ modifiers: ["ControlOrMeta"] });
  const target = (await row(page, 1).boundingBox())!;
  await dragRowTo(page, row(page, 4), target.x + 300, target.y + 4);
  await expect(page.locator(".mll-plslot.is-drop-before")).toHaveCount(1);
  await expect(page.locator(".mll-plrow.is-dragging")).toHaveCount(2);
  await page.mouse.up();

  const expected = [ids[0], ids[3], ids[4], ids[1], ids[2], ids[5]];
  await expect.poll(() => domIds(page)).toEqual(expected);
  await expect.poll(() => serverIds(page, id)).toEqual(expected);
  await expect(selectedRows(page)).toHaveCount(2);
  await expect(page.locator(".mll-plrow.is-dragging")).toHaveCount(0);
  await expect(page.locator(".mll-plslot.is-drop-before")).toHaveCount(0);
  assertNoErrors(tracker);
});

test("末尾へ落とす。選択の外の行を掴むとその行だけが動き、並びが変わらない位置では線を出さない", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  const { id, ids } = await seed(page);
  await openPlaylistPage(page);

  const last = (await row(page, 5).boundingBox())!;
  await dragRowTo(page, row(page, 0), last.x + 300, last.y + last.height + 20);
  await expect(page.locator(".mll-plslot.is-drop-after")).toHaveCount(1);
  await page.mouse.up();
  const expected = [...ids.slice(1), ids[0]];
  await expect.poll(() => serverIds(page, id)).toEqual(expected);
  await expect.poll(() => domIds(page)).toEqual(expected);
  await expect(page.locator(`[data-item-id="${ids[0]}"]`)).toHaveClass(/is-on/);

  // 自分の下は並びが変わらない
  const second = (await row(page, 1).boundingBox())!;
  await dragRowTo(page, row(page, 1), second.x + 300, second.y + second.height - 2);
  await expect(page.locator(".mll-plslot.is-drop-before, .mll-plslot.is-drop-after")).toHaveCount(
    0,
  );
  await page.mouse.up();
  expect(await serverIds(page, id)).toEqual(expected);
  assertNoErrors(tracker);
});
