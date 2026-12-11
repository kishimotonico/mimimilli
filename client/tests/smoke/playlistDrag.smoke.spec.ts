// プレイリストのドラッグ（作品・トラックを足す、項目をキュー・別のプレイリストへ運ぶ）、キューから保存、シャッフル再生。ADR-0053。
import type { Locator, Page } from "@playwright/test";
import type { Playlist, PlaylistContents } from "@mimimilli/shared";
import { expect, test } from "./fixtures";
import { assertNoErrors, openApp, toastItems, trackErrors } from "./support";

const LIB_WORK = "RJ501001";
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

async function createPlaylist(page: Page, name: string, items: unknown[] = []): Promise<Playlist> {
  const res = await page.request.post("/api/playlists", { data: { name, items } });
  expect(res.status()).toBe(201);
  return ((await res.json()) as { playlist: Playlist }).playlist;
}

async function contentsOf(page: Page, id: string): Promise<PlaylistContents> {
  return (await (await page.request.get(`/api/playlists/${id}`)).json()) as PlaylistContents;
}

/** 作品まるごと・トラック・灰色・別作品のトラックの4項目 */
async function seedMixed(page: Page, name: string) {
  const whole = await workOf(page, WHOLE);
  const trackWork = await workOf(page, TRACK_WORK);
  const otherWork = await workOf(page, OTHER_TRACK_WORK);
  const playlist = await createPlaylist(page, name, [
    { kind: "work", workId: WHOLE },
    { kind: "track", workId: TRACK_WORK, trackId: trackWork.tracks[0]!.id },
    { kind: "work", workId: MISSING },
    { kind: "track", workId: OTHER_TRACK_WORK, trackId: otherWork.tracks[1]!.id },
  ]);
  return {
    id: playlist.id,
    wholeTracks: whole.tracks.map((track) => track.title),
    trackTitle: trackWork.tracks[0]!.title,
    otherTrackTitle: otherWork.tracks[1]!.title,
  };
}

const rail = (page: Page) => page.locator(".mll-sidebar");
const plSection = (page: Page) => rail(page).locator('[data-sidebar-section="playlists"]');
const libSection = (page: Page) => rail(page).locator('[data-sidebar-section="library"]');
const sidebarRow = (page: Page, name: string) =>
  plSection(page).locator("[data-sidebar-row]").filter({ hasText: name });
const rows = (page: Page) => page.locator("[data-playlist-list] [data-item-id]");
const barEntry = (page: Page) => page.locator(".mle-bar1 [data-queue-entry]");
const queuePanel = (page: Page) => page.locator("[data-queue-panel]:not([inert])");
const queueTitles = (page: Page) =>
  queuePanel(page)
    .locator("[data-queue-row]")
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("aria-label")));
const libraryWork = (page: Page, id: string) => page.locator(`[data-work-id="${id}"]`);

async function openPlaylistPage(page: Page, name: string) {
  await openApp(page);
  await sidebarRow(page, name).click();
  await expect(page.getByRole("heading", { name })).toBeVisible();
}

async function dragTo(page: Page, source: Locator, x: number, y: number) {
  await source.hover();
  await page.mouse.down();
  await page.mouse.move(x, y, { steps: 10 });
  await page.mouse.move(x + 2, y, { steps: 2 });
}

async function dragOnto(page: Page, source: Locator, target: Locator) {
  const box = (await target.boundingBox())!;
  await dragTo(page, source, box.x + box.width / 2, box.y + box.height / 2);
}

async function openWorkTrackRow(page: Page, workId: string) {
  await libraryWork(page, workId).click();
  const trackRow = page.locator(".mle-prv [data-track-id]").nth(1);
  await expect(trackRow).toBeVisible();
  return trackRow;
}

test("作品を、ピン留めも含むプレイリストの行へ落とすと末尾に足し、「元に戻す」で外す。非表示の行は先にならない", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  const bedtime = await createPlaylist(page, "寝る前");
  await page.request.patch(`/api/playlists/${bedtime.id}`, { data: { pinned: true } });
  const other = await createPlaylist(page, "作業");
  const hidden = await createPlaylist(page, "しまった");
  await page.request.patch(`/api/playlists/${hidden.id}`, { data: { hidden: true } });
  await openApp(page);

  await dragOnto(page, libraryWork(page, LIB_WORK), sidebarRow(page, "寝る前"));
  await expect(sidebarRow(page, "寝る前")).toHaveClass(/is-work-drop/);
  await expect(sidebarRow(page, "寝る前")).toHaveClass(/is-work-over/);
  await expect(sidebarRow(page, "作業")).toHaveClass(/is-work-drop/);
  await expect(plSection(page).locator(".is-hidden-row")).toHaveClass(/is-work-dim/);
  await expect(plSection(page).locator(".is-hidden-row")).not.toHaveClass(/is-work-drop/);
  await page.mouse.up();

  await expect(toastItems(page)).toContainText("「寝る前」に追加しました");
  await expect.poll(async () => (await contentsOf(page, bedtime.id)).items.length).toBe(1);
  expect((await contentsOf(page, bedtime.id)).items[0]!.ref).toEqual({
    kind: "work",
    workId: LIB_WORK,
  });
  expect((await contentsOf(page, other.id)).items).toHaveLength(0);
  await expect(plSection(page).locator(".is-work-drop")).toHaveCount(0);

  await toastItems(page).getByRole("button", { name: "元に戻す" }).click();
  await expect.poll(async () => (await contentsOf(page, bedtime.id)).items.length).toBe(0);
  assertNoErrors(tracker);
});

test("トラック行を運んでいる間は、ライブラリの節が薄くなり、プレイリストの行へ落とすとトラックの項目になる", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  const list = await createPlaylist(page, "雨の日");
  await openApp(page);
  const trackRow = await openWorkTrackRow(page, LIB_WORK);
  const trackId = (await trackRow.getAttribute("data-track-id"))!;

  const target = sidebarRow(page, "雨の日");
  await dragOnto(page, trackRow, target);
  await expect(libSection(page).locator(".is-work-dim").first()).toBeVisible();
  await expect(libSection(page).locator(".is-work-drop")).toHaveCount(0);
  await expect(target).toHaveClass(/is-work-over/);
  await page.mouse.up();

  await expect.poll(async () => (await contentsOf(page, list.id)).items.length).toBe(1);
  expect((await contentsOf(page, list.id)).items[0]!.ref).toEqual({
    kind: "track",
    workId: LIB_WORK,
    trackId,
  });
  await expect(toastItems(page)).toContainText("「雨の日」に追加しました");
  assertNoErrors(tracker);
});

test("畳んだ節の見出しの上で止まると、節が開き、開いた状態は再読み込み後も残る", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  const list = await createPlaylist(page, "寝る前");
  await openApp(page);
  const title = plSection(page).getByRole("button", { name: "プレイリスト", exact: true });
  await title.click();
  await expect(title).toHaveAttribute("aria-expanded", "false");
  await expect(plSection(page).locator("[data-sidebar-row]")).toHaveCount(0);

  const box = (await title.boundingBox())!;
  await dragTo(page, libraryWork(page, LIB_WORK), box.x + 20, box.y + box.height / 2);
  await page.waitForTimeout(150);
  await expect(title).toHaveAttribute("aria-expanded", "false");
  await expect(title).toHaveAttribute("aria-expanded", "true", { timeout: 3000 });
  await dragOnto(page, libraryWork(page, LIB_WORK), sidebarRow(page, "寝る前"));
  await page.mouse.up();
  await expect.poll(async () => (await contentsOf(page, list.id)).items.length).toBe(1);

  await page.reload();
  await expect(
    plSection(page).getByRole("button", { name: "プレイリスト", exact: true }),
  ).toHaveAttribute("aria-expanded", "true");
  assertNoErrors(tracker);
});

test("プレイリストの項目を、キューボタンとパネルへ落とすと、灰色の項目を除いて足す", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  const seeded = await seedMixed(page, "寝る前");
  await openPlaylistPage(page, "寝る前");
  await rows(page).nth(0).dblclick();
  await expect(page.locator(".mle-bar1")).toBeVisible();
  await barEntry(page).click();
  const before = await queueTitles(page);
  expect(before).toEqual([...seeded.wholeTracks, seeded.trackTitle, seeded.otherTrackTitle]);
  await barEntry(page).click();

  // 灰色を含む4行を選び、キューボタンへ
  await rows(page).nth(0).click();
  await rows(page)
    .nth(3)
    .click({ modifiers: ["Shift"] });
  await dragOnto(page, rows(page).nth(1), barEntry(page));
  await expect(barEntry(page)).toHaveClass(/is-queue-over/);
  await page.mouse.up();
  await barEntry(page).click();
  await expect.poll(() => queueTitles(page)).toEqual([...before, ...before]);

  // ボタンの上で止めてパネルを開き、行の間へ
  await rows(page).nth(1).click();
  await dragOnto(page, rows(page).nth(1), barEntry(page));
  await expect(queuePanel(page)).toBeVisible({ timeout: 5000 });
  await page.waitForTimeout(600);
  const nowRow = queuePanel(page).locator("[data-queue-row]").first();
  const box = (await nowRow.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height - 3, { steps: 6 });
  await page.mouse.move(box.x + box.width / 2 + 2, box.y + box.height - 3, { steps: 2 });
  await page.mouse.up();
  await expect.poll(async () => (await queueTitles(page)).length).toBe(before.length * 2 + 1);
  const after = await queueTitles(page);
  expect(after.slice(0, 2)).toEqual([before[0], seeded.trackTitle]);
  assertNoErrors(tracker);
});

test("プレイリストの項目を別のプレイリストの行へ落とすと灰色を除いて足し、自分の行は先にならない", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  const seeded = await seedMixed(page, "寝る前");
  const target = await createPlaylist(page, "別");
  await openPlaylistPage(page, "寝る前");

  await rows(page).nth(0).click();
  await rows(page)
    .nth(3)
    .click({ modifiers: ["Shift"] });
  await dragOnto(page, rows(page).nth(1), sidebarRow(page, "別"));
  await expect(sidebarRow(page, "寝る前")).toHaveClass(/is-work-dim/);
  await expect(sidebarRow(page, "寝る前")).not.toHaveClass(/is-work-drop/);
  await expect(sidebarRow(page, "別")).toHaveClass(/is-work-over/);
  await expect(libSection(page).locator(".is-work-dim").first()).toBeVisible();
  await page.mouse.up();

  await expect.poll(async () => (await contentsOf(page, target.id)).items.length).toBe(3);
  expect((await contentsOf(page, target.id)).items.map((item) => item.ref.workId)).toEqual([
    WHOLE,
    TRACK_WORK,
    OTHER_TRACK_WORK,
  ]);
  expect((await contentsOf(page, seeded.id)).items).toHaveLength(4);
  await expect(toastItems(page)).toContainText("3件を「別」に追加しました");
  assertNoErrors(tracker);
});

test("キューのパネルの … から、1番から最後までのまとまりは作品まるごとの1項目、単独のトラックはトラックの項目にして保存する", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  const seeded = await seedMixed(page, "寝る前");
  await openPlaylistPage(page, "寝る前");
  await rows(page).nth(0).dblclick();
  await expect(page.locator(".mle-bar1")).toBeVisible();
  await barEntry(page).click();
  await expect(queuePanel(page).locator("[data-queue-row]")).toHaveCount(
    seeded.wholeTracks.length + 2,
  );

  await queuePanel(page).getByRole("button", { name: "その他の操作" }).first().click();
  await page.getByRole("menuitem", { name: "プレイリストとして保存…" }).click();
  const dialog = page.getByRole("dialog", { name: "新しいプレイリスト" });
  await expect(dialog).toBeVisible();
  const input = dialog.getByRole("textbox", { name: "名前" });
  await expect(input).toBeFocused();
  expect(
    await input.evaluate((el: HTMLInputElement) => el.selectionEnd! - el.selectionStart!),
  ).toBe("新しいプレイリスト".length);
  await page.keyboard.type("保存したキュー");
  await dialog.getByRole("button", { name: "作成" }).click();

  await expect(toastItems(page)).toContainText("「保存したキュー」を作って追加しました");
  const saved = ((await (await page.request.get("/api/playlists")).json()) as Playlist[]).find(
    (playlist) => playlist.name === "保存したキュー",
  )!;
  await expect.poll(async () => (await contentsOf(page, saved.id)).items.length).toBe(3);
  expect((await contentsOf(page, saved.id)).items.map((item) => item.ref)).toEqual([
    { kind: "work", workId: WHOLE },
    expect.objectContaining({ kind: "track", workId: TRACK_WORK }),
    expect.objectContaining({ kind: "track", workId: OTHER_TRACK_WORK }),
  ]);
  assertNoErrors(tracker);
});

test("シャッフル再生は、灰色を除いた項目の単位で混ぜ、作品まるごとは中の順を保つ", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  const seeded = await seedMixed(page, "寝る前");
  await openPlaylistPage(page, "寝る前");
  const button = page.getByRole("button", { name: "シャッフル再生" });
  await expect(button).toBeEnabled();

  const expected = [...seeded.wholeTracks, seeded.trackTitle, seeded.otherTrackTitle];
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await button.click();
    await expect(page.locator(".mle-bar1")).toBeVisible();
    if (!(await queuePanel(page).count())) await barEntry(page).click();
    await expect.poll(async () => (await queueTitles(page)).length).toBe(expected.length);
    const titles = (await queueTitles(page)) as string[];
    expect([...titles].sort()).toEqual([...expected].sort());
    const start = titles.indexOf(seeded.wholeTracks[0]!);
    expect(titles.slice(start, start + seeded.wholeTracks.length)).toEqual(seeded.wholeTracks);
  }
  assertNoErrors(tracker);
});
