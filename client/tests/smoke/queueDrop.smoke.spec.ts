// 作品とトラック行をドラッグして、再生キューへ足す（ADR-0052）
import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { assertNoErrors, openApp, trackErrors } from "./support";

const PLAYING_ID = "RJ501001";
const PLAYING_TITLE = "夜更けの図書室で囁き朗読";

interface FixtureWork {
  defaultVariantId: string;
  variants: Array<{ id: string; tracks: Array<{ title: string }> }>;
}

async function trackTitles(page: Page, workId: string) {
  const work = (await (await page.request.get(`/api/works/${workId}`)).json()) as FixtureWork;
  return work.variants
    .find((variant) => variant.id === work.defaultVariantId)!
    .tracks.map((track) => track.title);
}

async function startPlaying(page: Page) {
  const titles = await trackTitles(page, PLAYING_ID);
  await page.getByText(PLAYING_TITLE, { exact: false }).click();
  await page
    .locator(".mle-prv")
    .getByRole("button", { name: `${titles[0]!}を再生` })
    .click();
  await expect(page.locator(".mle-bar1")).toBeVisible();
  return titles;
}

const otherWorks = (page: Page) =>
  page.locator("[data-work-id][data-flat-index]").filter({ hasNotText: PLAYING_TITLE });
const workIdOf = async (row: Locator) => (await row.getAttribute("data-work-id"))!;
const barEntry = (page: Page) => page.locator(".mle-bar1 [data-queue-entry]");
const queuePanel = (page: Page) => page.locator("[data-queue-panel]:not([inert])");
const queueRows = (page: Page) => queuePanel(page).locator("[data-queue-row]");
const queueRow = (page: Page, title: string) =>
  queuePanel(page).locator(`[data-queue-row][aria-label="${title}"]`);
const rowTitles = (page: Page) =>
  queueRows(page).evaluateAll((rows) => rows.map((row) => row.getAttribute("aria-label")));
const nowTitle = (page: Page) =>
  queuePanel(page).locator("[data-queue-row].is-now").getAttribute("aria-label");

/** ネイティブのドラッグを、途中で止められるように手で動かす */
async function dragTo(page: Page, source: Locator, x: number, y: number) {
  await source.hover();
  await page.mouse.down();
  await page.mouse.move(x, y, { steps: 10 });
  await page.mouse.move(x + 2, y, { steps: 2 });
}

async function centerOf(target: Locator) {
  const box = (await target.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, box };
}

async function dragOnto(page: Page, source: Locator, target: Locator, edge?: "top" | "bottom") {
  const { x, y, box } = await centerOf(target);
  await dragTo(
    page,
    source,
    x,
    edge === "top" ? box.y + 3 : edge === "bottom" ? box.y + box.height - 3 : y,
  );
}

test("作品を1件・複数選択でキューボタンへ落とすと、表示順に末尾へ入り、再生中は変わらない", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);
  await startPlaying(page);
  await barEntry(page).click();
  const before = await rowTitles(page);
  const now = await nowTitle(page);
  await barEntry(page).click();

  const first = otherWorks(page).nth(0);
  const second = otherWorks(page).nth(1);
  const ids = [await workIdOf(first), await workIdOf(second)];

  // 1件
  await dragOnto(page, first, barEntry(page));
  await expect(barEntry(page)).toHaveClass(/is-queue-drop/);
  await expect(barEntry(page)).toHaveClass(/is-queue-over/);
  await page.mouse.up();
  const firstTitles = await trackTitles(page, ids[0]!);
  await barEntry(page).click();
  await expect.poll(() => rowTitles(page)).toEqual([...before, ...firstTitles]);
  expect(await nowTitle(page)).toBe(now);
  await barEntry(page).click();

  // 複数選択は、選んだ順でなく一覧の表示順
  await second.click();
  await first.click({ modifiers: ["ControlOrMeta"] });
  await dragOnto(page, second, barEntry(page));
  await page.mouse.up();
  const secondTitles = await trackTitles(page, ids[1]!);
  await barEntry(page).click();
  await expect
    .poll(() => rowTitles(page))
    .toEqual([...before, ...firstTitles, ...firstTitles, ...secondTitles]);
  expect(await nowTitle(page)).toBe(now);
  assertNoErrors(tracker);
});

test("作品を開いたパネルの行の間・見出しの上へ落とすと、その位置に入る", async ({ page }) => {
  const tracker = trackErrors(page);
  await openApp(page);
  const titles = await startPlaying(page);
  await barEntry(page).click();
  await expect(queueRows(page)).toHaveCount(titles.length);

  const first = otherWorks(page).nth(0);
  const second = otherWorks(page).nth(1);
  const firstTitles = await trackTitles(page, await workIdOf(first));
  const third = otherWorks(page).nth(2);
  const secondTitles = await trackTitles(page, await workIdOf(second));
  const thirdTitles = await trackTitles(page, await workIdOf(third));

  await dragOnto(page, first, queueRow(page, titles[1]!), "top");
  await expect(queueRow(page, titles[1]!)).toHaveClass(/is-drop-before/);
  await page.mouse.up();
  await expect.poll(() => rowTitles(page)).toEqual([titles[0], ...firstTitles, ...titles.slice(1)]);

  // まとまりの間のすき間は、末尾ではなく下の見出しの前
  const heading = queuePanel(page).locator("[data-queue-heading]");
  await expect(heading).toHaveCount(3);
  const gapBox = (await heading.nth(1).boundingBox())!;
  await dragTo(page, second, gapBox.x + gapBox.width / 2, gapBox.y - 3);
  await expect(queuePanel(page).locator(".mle-queue__gap-line.is-before")).toBeVisible();
  await expect(queuePanel(page).locator(".mle-queue__drop-end.is-drop-end")).toHaveCount(0);
  await page.mouse.up();
  await expect
    .poll(() => rowTitles(page))
    .toEqual([titles[0], ...secondTitles, ...firstTitles, ...titles.slice(1)]);

  await dragOnto(page, third, heading.first(), "top");
  await page.mouse.up();
  await expect
    .poll(() => rowTitles(page))
    .toEqual([...thirdTitles, titles[0], ...secondTitles, ...firstTitles, ...titles.slice(1)]);
  assertNoErrors(tracker);
});

/** 別の作品のトラック行を掴み、キューボタンの上でパネルが開くまで留める */
async function holdTrackOverButton(page: Page) {
  const titles = await startPlaying(page);
  const other = otherWorks(page).nth(0);
  const otherTitles = await trackTitles(page, await workIdOf(other));
  await other.click();
  const trackRow = page.locator(`.mle-prv [data-track-id]`).nth(1);
  await expect(trackRow).toBeVisible();
  await dragOnto(page, trackRow, barEntry(page));
  await expect(queuePanel(page)).toBeVisible({ timeout: 5000 });
  // 開く動きが終わって位置が動かなくなるまで待つ
  let previous = "";
  await expect
    .poll(async () => {
      const current = JSON.stringify(await queuePanel(page).boundingBox());
      const settled = current === previous;
      previous = current;
      return settled;
    })
    .toBe(true);
  return { titles, trackTitle: otherTitles[1]! };
}

test("トラック行をキューボタンの上で留めてパネルが開いたら、行の間へ落とすとその位置に入る", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);
  const { titles, trackTitle } = await holdTrackOverButton(page);

  const { x, box } = await centerOf(queueRow(page, titles[1]!));
  await page.mouse.move(x, box.y + 3, { steps: 6 });
  await page.mouse.move(x + 2, box.y + 3, { steps: 2 });
  await expect(queueRow(page, titles[1]!)).toHaveClass(/is-drop-before/);
  await page.mouse.up();
  await expect.poll(() => rowTitles(page)).toEqual([titles[0], trackTitle, ...titles.slice(1)]);
  assertNoErrors(tracker);
});

test("キューボタンの上に乗ってすぐ離れたら、パネルは開かない", async ({ page }) => {
  const tracker = trackErrors(page);
  await openApp(page);
  await startPlaying(page);
  const other = otherWorks(page).nth(0);
  await other.click();
  const trackRow = page.locator(`.mle-prv [data-track-id]`).nth(1);
  await expect(trackRow).toBeVisible();

  await dragOnto(page, trackRow, barEntry(page));
  await page.mouse.move(40, 300, { steps: 2 });
  await expect(barEntry(page)).not.toHaveClass(/is-queue-over/);
  await page.waitForTimeout(1200);
  await expect(queuePanel(page)).toHaveCount(0);
  await page.mouse.up();
  assertNoErrors(tracker);
});

test("トラック行をキューボタンの上で留めて、一覧の余白へ落とすと末尾に入る", async ({ page }) => {
  const tracker = trackErrors(page);
  await openApp(page);
  const { titles, trackTitle } = await holdTrackOverButton(page);

  const list = queuePanel(page).locator("[data-queue-list]");
  const box = (await list.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height - 8, { steps: 6 });
  await expect(list.locator(".mle-queue__drop-end")).toHaveClass(/is-drop-end/);
  await page.mouse.up();
  await expect.poll(() => rowTitles(page)).toEqual([...titles, trackTitle]);
  assertNoErrors(tracker);
});

test("作品ページのトラック行を掴んでいる間は、サイドバーのコレクションが落とし先にならない", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);
  await otherWorks(page).nth(0).click();
  const trackRow = page.locator(".mle-prv [data-track-id]").nth(0);
  await expect(trackRow).toBeVisible();
  const all = page.locator(".mll-sidebar [data-sidebar-row]").first();

  await dragTo(page, trackRow, 40, 300);
  await expect(page.locator(".mll-sidebar [data-sidebar-row].is-work-dim").first()).toBeVisible();
  await expect(page.locator(".mll-sidebar .is-work-drop")).toHaveCount(0);
  await expect(all).not.toHaveClass(/is-work-over/);
  await page.mouse.up();
  await expect(page.locator(".mll-sidebar .is-work-dim")).toHaveCount(0);
  assertNoErrors(tracker);
});
