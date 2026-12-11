// プレイリストの画面: 項目の一覧・選択・再生・キューへの追加・サイドバーからの再生。ADR-0053。
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { assertNoErrors, openApp, trackErrors } from "./support";

const WHOLE = "RJ501003";
const TRACK_WORK = "RJ501002";
const OTHER_TRACK_WORK = "RJ501004";
const MISSING = "RJ501010";

interface FixtureWork {
  title: string;
  defaultVariantId: string;
  variants: Array<{ id: string; tracks: Array<{ id: string; title: string }> }>;
}

async function workOf(page: Page, id: string) {
  const work = (await (await page.request.get(`/api/works/${id}`)).json()) as FixtureWork;
  const variant = work.variants.find((candidate) => candidate.id === work.defaultVariantId)!;
  return { title: work.title, tracks: variant.tracks };
}

interface Seeded {
  id: string;
  /** 行の題（作品まるごと・トラック・灰色の行の順） */
  rowTitles: string[];
  wholeTracks: string[];
  trackTitle: string;
  otherTrackTitle: string;
}

/** 作品まるごと・トラック・灰色（見つからない作品）・別作品のトラックの4項目を持つプレイリストを作る */
async function seedPlaylist(page: Page, name = "寝る前"): Promise<Seeded> {
  const whole = await workOf(page, WHOLE);
  const trackWork = await workOf(page, TRACK_WORK);
  const otherWork = await workOf(page, OTHER_TRACK_WORK);
  const missing = await workOf(page, MISSING);
  const res = await page.request.post("/api/playlists", {
    data: {
      name,
      items: [
        { kind: "work", workId: WHOLE },
        { kind: "track", workId: TRACK_WORK, trackId: trackWork.tracks[0]!.id },
        { kind: "work", workId: MISSING },
        { kind: "track", workId: OTHER_TRACK_WORK, trackId: otherWork.tracks[1]!.id },
      ],
    },
  });
  expect(res.status()).toBe(201);
  const { playlist } = (await res.json()) as { playlist: { id: string } };
  return {
    id: playlist.id,
    rowTitles: [whole.title, trackWork.tracks[0]!.title, missing.title, otherWork.tracks[1]!.title],
    wholeTracks: whole.tracks.map((track) => track.title),
    trackTitle: trackWork.tracks[0]!.title,
    otherTrackTitle: otherWork.tracks[1]!.title,
  };
}

const sidebarRow = (page: Page, name: string) =>
  page.locator(".mll-sidebar [data-sidebar-row]").filter({ hasText: name });
const rows = (page: Page) => page.locator("[data-playlist-list] [data-item-id]");
const row = (page: Page, index: number) => rows(page).nth(index);
const menu = (page: Page) => page.getByRole("menu");
const barEntry = (page: Page) => page.locator(".mle-bar1 [data-queue-entry]");
const queuePanel = (page: Page) => page.locator("[data-queue-panel]:not([inert])");
const queueTitles = (page: Page) =>
  queuePanel(page)
    .locator("[data-queue-row]")
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("aria-label")));
const nowTitle = (page: Page) =>
  queuePanel(page).locator("[data-queue-row].is-now").getAttribute("aria-label");

async function openPlaylistPage(page: Page, name = "寝る前") {
  await openApp(page);
  await sidebarRow(page, name).click();
  await expect(page.getByRole("heading", { name })).toBeVisible();
}

test("作品まるごとの行・トラックの行・灰色の行が出て、灰色の行は2行目に理由を出す", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  const seeded = await seedPlaylist(page);
  await openPlaylistPage(page);

  await expect(page.getByText("4 項目")).toBeVisible();
  await expect(rows(page)).toHaveCount(4);
  await expect(row(page, 0)).toContainText(seeded.rowTitles[0]!);
  await expect(row(page, 0)).toContainText(`${seeded.wholeTracks.length} トラック`);
  await expect(row(page, 1)).toContainText(seeded.trackTitle);
  await expect(row(page, 1)).toContainText("01");
  await expect(row(page, 2)).toHaveClass(/is-off/);
  await expect(row(page, 2)).toContainText("作品のファイルが見つかりません");
  await expect(row(page, 0)).not.toHaveClass(/is-off/);

  // 同じ高さで並ぶ
  const heights = await rows(page).evaluateAll((nodes) =>
    nodes.map((node) => node.getBoundingClientRect().height),
  );
  expect(new Set(heights).size).toBe(1);
  assertNoErrors(tracker);
});

test("行を押すと選択し、Ctrl と Shift で複数選択できる。再生はまだ始まらない", async ({ page }) => {
  const tracker = trackErrors(page);
  await seedPlaylist(page);
  await openPlaylistPage(page);

  await row(page, 1).click();
  await expect(row(page, 1)).toHaveClass(/is-on/);
  await expect(row(page, 0)).not.toHaveClass(/is-on/);
  await expect(page.locator(".mle-bar1")).toHaveCount(0);

  await row(page, 3).click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator("[data-playlist-list] .is-on")).toHaveCount(2);

  await row(page, 0).click();
  await row(page, 3).click({ modifiers: ["Shift"] });
  await expect(page.locator("[data-playlist-list] .is-on")).toHaveCount(4);
  await expect(page.locator(".mle-bar1")).toHaveCount(0);
  assertNoErrors(tracker);
});

test("ダブルクリックでその行から再生し、キューは灰色を除いた項目の列に置き換わる", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  const seeded = await seedPlaylist(page);
  await openPlaylistPage(page);

  await row(page, 1).dblclick();
  await expect(page.locator(".mle-bar1")).toBeVisible();
  await barEntry(page).click();
  await expect
    .poll(() => queueTitles(page))
    .toEqual([...seeded.wholeTracks, seeded.trackTitle, seeded.otherTrackTitle]);
  expect(await nowTitle(page)).toBe(seeded.trackTitle);
  await barEntry(page).click();

  // 鳴っている行に印が付く。灰色の行はダブルクリックしても何も起きない
  await expect(row(page, 1)).toHaveAttribute("data-now", "");
  await expect(row(page, 0)).not.toHaveAttribute("data-now", "");
  await row(page, 2).dblclick();
  await barEntry(page).click();
  expect(await nowTitle(page)).toBe(seeded.trackTitle);
  assertNoErrors(tracker);
});

test("番号の位置の ▶ でその行から再生する。ホバーすると鳴っている行も ▶ に置き換わる", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  const seeded = await seedPlaylist(page);
  await openPlaylistPage(page);

  await row(page, 3).hover();
  await row(page, 3)
    .getByRole("button", { name: /から再生$/ })
    .click();
  await barEntry(page).click();
  await expect
    .poll(() => queueTitles(page))
    .toEqual([...seeded.wholeTracks, seeded.trackTitle, seeded.otherTrackTitle]);
  expect(await nowTitle(page)).toBe(seeded.otherTrackTitle);
  await barEntry(page).click();

  const numberCell = row(page, 3).locator(".mll-plrow__n");
  await expect(row(page, 3)).toHaveAttribute("data-now", "");
  const playButton = row(page, 3).locator(".mll-plrow__play");
  const mark = row(page, 3).locator(".mll-plrow__n-mark");
  await page.mouse.move(0, 0);
  await expect(playButton).toBeHidden();
  await expect(mark).toBeVisible();
  await row(page, 3).hover();
  await expect(playButton).toBeVisible();
  await expect(mark).toBeHidden();
  const cell = (await numberCell.boundingBox())!;
  const button = (await playButton.boundingBox())!;
  expect(Math.abs(button.x + button.width / 2 - (cell.x + cell.width / 2))).toBeLessThan(1);

  // 灰色の行には ▶ が出ない
  await row(page, 2).hover();
  await expect(row(page, 2).locator(".mll-plrow__play")).toHaveCount(0);
  assertNoErrors(tracker);
});

test("見出しの再生・次に再生・末尾に追加と、行のメニューで、灰色の行はキューへ入らない", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  const seeded = await seedPlaylist(page);
  await openPlaylistPage(page);

  await page.getByRole("button", { name: "再生", exact: true }).click();
  await barEntry(page).click();
  await expect
    .poll(() => queueTitles(page))
    .toEqual([...seeded.wholeTracks, seeded.trackTitle, seeded.otherTrackTitle]);
  await barEntry(page).click();

  // 末尾に追加（灰色を除く）
  await page.getByRole("button", { name: "再生メニュー" }).click();
  await menu(page).getByRole("menuitem", { name: "末尾に追加" }).click();
  await barEntry(page).click();
  const queued = [...seeded.wholeTracks, seeded.trackTitle, seeded.otherTrackTitle];
  await expect.poll(() => queueTitles(page)).toEqual([...queued, ...queued.slice(0)]);
  await barEntry(page).click();

  // 行の右クリックから次に再生
  await row(page, 1).click({ button: "right" });
  await expect(menu(page).getByRole("menuitem")).toHaveText([
    "ここから再生",
    "キューに追加",
    "作品ページを開く",
    "プレイリストから外す",
  ]);
  await menu(page).getByRole("menuitem", { name: "キューに追加" }).hover();
  await page.getByRole("menuitem", { name: "次に再生" }).click();
  await barEntry(page).click();
  const titles = await queueTitles(page);
  expect(titles).toHaveLength(queued.length * 2 + 1);
  expect(titles[1]).toBe(seeded.trackTitle);
  await barEntry(page).click();

  // 灰色の行は再生とキューへ足す操作が無効
  await row(page, 2).click({ button: "right" });
  await expect(menu(page).getByRole("menuitem", { name: "ここから再生" })).toBeDisabled();
  await expect(menu(page).getByRole("menuitem", { name: "キューに追加" })).toBeDisabled();
  await page.keyboard.press("Escape");
  assertNoErrors(tracker);
});

test("空のプレイリストでは再生とシャッフル再生が無効で、サイドバーの右クリックの再生は知らせるだけ", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  const res = await page.request.post("/api/playlists", { data: { name: "空" } });
  expect(res.status()).toBe(201);
  await openPlaylistPage(page, "空");
  await expect(page.getByRole("button", { name: "再生", exact: true })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await expect(page.getByRole("button", { name: "シャッフル再生" })).toBeDisabled();

  await sidebarRow(page, "空").click({ button: "right" });
  await menu(page).getByRole("menuitem", { name: "再生", exact: true }).click();
  await expect(page.getByText("再生できる項目がありません")).toBeVisible();
  await expect(page.locator(".mle-bar1")).toHaveCount(0);
  assertNoErrors(tracker);
});

test("サイドバーの行の右クリックから、画面を開かずに再生・キューへ追加できる", async ({ page }) => {
  const tracker = trackErrors(page);
  const seeded = await seedPlaylist(page);
  await openApp(page);
  await sidebarRow(page, "寝る前").click({ button: "right" });
  await expect(menu(page).getByRole("menuitem")).toHaveText([
    "再生",
    "キューに追加",
    "ピン留め",
    "名前を変更",
    "非表示にする",
    "削除",
  ]);
  await menu(page).getByRole("menuitem", { name: "再生", exact: true }).click();
  await expect(page.locator(".mle-bar1")).toBeVisible();
  await barEntry(page).click();
  const queued = [...seeded.wholeTracks, seeded.trackTitle, seeded.otherTrackTitle];
  await expect.poll(() => queueTitles(page)).toEqual(queued);
  await barEntry(page).click();

  await sidebarRow(page, "寝る前").click({ button: "right" });
  await menu(page).getByRole("menuitem", { name: "キューに追加" }).hover();
  await page.getByRole("menuitem", { name: "末尾に追加" }).click();
  await barEntry(page).click();
  await expect.poll(() => queueTitles(page)).toEqual([...queued, ...queued]);
  await expect(page).not.toHaveURL(/\/playlist\//);
  assertNoErrors(tracker);
});

test("名前の ✎ でその場で名前を変えられる", async ({ page }) => {
  const tracker = trackErrors(page);
  await seedPlaylist(page);
  await openPlaylistPage(page);
  await page.getByRole("heading", { name: "寝る前" }).hover();
  await page.getByRole("button", { name: "名前を変更" }).click();
  const input = page.getByRole("textbox", { name: "プレイリストの名前" });
  await expect(input).toBeFocused();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type("おやすみ");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "おやすみ" })).toBeVisible();
  await expect(sidebarRow(page, "おやすみ")).toBeVisible();
  assertNoErrors(tracker);
});

test("見出しの … から名前を変更すると、入力欄が開いたままになり、確定できる", async ({ page }) => {
  const tracker = trackErrors(page);
  await seedPlaylist(page);
  await openPlaylistPage(page);
  await page.getByRole("main").getByRole("button", { name: "その他", exact: true }).click();
  await menu(page).getByRole("menuitem", { name: "名前を変更" }).click();
  const input = page.getByRole("textbox", { name: "プレイリストの名前" });
  await expect(input).toBeFocused();
  await page.waitForTimeout(300);
  await expect(input).toBeFocused();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type("ひとやすみ");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "ひとやすみ" })).toBeVisible();

  // キーボードで開いても同じ
  await page.getByRole("main").getByRole("button", { name: "その他", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(menu(page).getByRole("menuitem", { name: "名前を変更" })).toHaveAttribute(
    "data-highlighted",
    "",
  );
  await page.keyboard.press("Enter");
  await expect(input).toBeFocused();
  await page.waitForTimeout(300);
  await expect(input).toBeFocused();
  await page.keyboard.press("Escape");
  assertNoErrors(tracker);
});

test("キーボードで、Shift+↓ の連打は範囲を伸ばし、↑↓ は選択を移し、Enter で再生する", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  const seeded = await seedPlaylist(page);
  await openPlaylistPage(page);
  await row(page, 0).click();
  await page.keyboard.press("Shift+ArrowDown");
  await page.keyboard.press("Shift+ArrowDown");
  await page.keyboard.press("Shift+ArrowDown");
  await expect(page.locator("[data-playlist-list] .is-on")).toHaveCount(4);
  await expect(row(page, 0)).toHaveClass(/is-on/);

  await page.keyboard.press("ArrowUp");
  await expect(page.locator("[data-playlist-list] .is-on")).toHaveCount(1);
  await expect(row(page, 2)).toHaveClass(/is-on/);
  await page.keyboard.press("ControlOrMeta+a");
  await expect(page.locator("[data-playlist-list] .is-on")).toHaveCount(4);

  await row(page, 1).click();
  await page.keyboard.press("Enter");
  await barEntry(page).click();
  expect(await nowTitle(page)).toBe(seeded.trackTitle);
  assertNoErrors(tracker);
});

test("マウスで押した行・鳴らした行は、マウスを外すと番号と鳴っている印に戻る", async ({ page }) => {
  const tracker = trackErrors(page);
  await seedPlaylist(page);
  await openPlaylistPage(page);
  await row(page, 1).dblclick();
  await expect(row(page, 1)).toHaveAttribute("data-now", "");
  await page.mouse.move(5, 5);
  await expect(row(page, 1).locator(".mll-plrow__play")).toBeHidden();
  await expect(row(page, 1).locator(".mll-pleq")).toBeVisible();

  await row(page, 2).click();
  await page.mouse.move(5, 5);
  await expect(row(page, 2).locator(".mll-plrow__n-mark")).toBeVisible();
  await expect(row(page, 2).locator(".mll-plrow__n-mark")).toHaveText("3");
  assertNoErrors(tracker);
});

test("長い一覧は見出しと一緒にスクロールし、仮想化したまま End・Home で行が見える位置へ移る", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  const res = await page.request.post("/api/playlists", {
    data: {
      name: "長い",
      items: Array.from({ length: 80 }, () => ({ kind: "work", workId: WHOLE })),
    },
  });
  expect(res.status()).toBe(201);
  await openPlaylistPage(page, "長い");
  await expect(page.getByText("80 項目")).toBeVisible();
  expect(await rows(page).count()).toBeLessThan(80);

  const heading = page.getByRole("heading", { name: "長い" });
  await row(page, 0).click();
  await page.keyboard.press("End");
  await expect(rows(page).last()).toContainText("80");
  await expect(rows(page).last()).toBeInViewport();
  await expect(heading).not.toBeInViewport();
  await page.keyboard.press("Home");
  await expect(row(page, 0)).toBeInViewport();
  assertNoErrors(tracker);
});
