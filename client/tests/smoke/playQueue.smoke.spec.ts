import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { assertNoErrors, openApp, trackErrors } from "./support";

const WORK_ID = "RJ501001";
const WORK_TITLE = "夜更けの図書室で囁き朗読";

interface FixtureWork {
  defaultVariantId: string;
  variants: Array<{ id: string; tracks: Array<{ title: string }> }>;
}

async function playWork(page: Page) {
  const work = (await (await page.request.get(`/api/works/${WORK_ID}`)).json()) as FixtureWork;
  const titles = work.variants
    .find((variant) => variant.id === work.defaultVariantId)!
    .tracks.map((track) => track.title);
  await page.getByText(WORK_TITLE, { exact: false }).click();
  await page
    .locator(".mle-prv")
    .getByRole("button", { name: `${titles[1]!}を再生` })
    .click();
  // フィクスチャの音声は短く、押した直後に次のトラックへ進むことがある
  await expect
    .poll(async () =>
      titles.slice(1).includes((await page.locator(".mle-bar1__track").textContent()) ?? ""),
    )
    .toBe(true);
  return titles;
}

const queuePanel = (page: Page) => page.locator("[data-queue-panel]:not([inert])");
const barEntry = (page: Page) => page.locator(".mle-bar1 [data-queue-entry]");
const queueRow = (page: Page, title: string) =>
  queuePanel(page).locator(`[data-queue-row][aria-label="${title}"]`);
const rowTitles = (page: Page) =>
  queuePanel(page)
    .locator("[data-queue-row]")
    .evaluateAll((rows) => rows.map((row) => row.getAttribute("aria-label")));

async function defaultTrackTitles(page: Page, workId: string) {
  const work = (await (await page.request.get(`/api/works/${workId}`)).json()) as FixtureWork;
  return work.variants
    .find((variant) => variant.id === work.defaultVariantId)!
    .tracks.map((track) => track.title);
}

test("作品の右クリックの「キューに追加」から次に再生すると、現在の直後へ入る", async ({ page }) => {
  const tracker = trackErrors(page);
  await openApp(page);
  const titles = await playWork(page);
  const row = page.locator("[data-work-id][data-flat-index]").filter({ hasNotText: WORK_TITLE });
  const other = row.first();
  const otherId = (await other.getAttribute("data-work-id"))!;
  const otherTitles = await defaultTrackTitles(page, otherId);

  await other.click({ button: "right" });
  await page.getByRole("menuitem", { name: "キューに追加" }).hover();
  await page.getByRole("menuitem", { name: "次に再生" }).click();
  await expect(page.getByRole("menu")).toHaveCount(0);

  await barEntry(page).click();
  const nowTitle = (await queuePanel(page)
    .locator("[data-queue-row].is-now")
    .getAttribute("aria-label"))!;
  const nowIndex = titles.indexOf(nowTitle);
  await expect
    .poll(() => rowTitles(page))
    .toEqual([...titles.slice(0, nowIndex + 1), ...otherTitles, ...titles.slice(nowIndex + 1)]);
  await expect(page.locator("[data-scope='toast'][data-part='root']")).toHaveCount(0);

  assertNoErrors(tracker);
});

test("「キューに追加 ▸」の Esc は子のメニューだけを閉じ、もう一度で全部閉じて行へ戻る", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);
  const rows = page.locator("[data-work-id][data-flat-index]");
  const target = rows.nth(1);
  await target.click();
  await target.click({ button: "right" });
  const parent = page.getByRole("menu", { name: "作品" });
  await page.getByRole("menuitem", { name: "キューに追加" }).hover();
  await expect(page.getByRole("menu", { name: "キューに追加" })).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu", { name: "キューに追加" })).toHaveCount(0);
  await expect(parent).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(target).toBeFocused();
  await expect(page.locator("[data-work-id].is-on")).toHaveCount(1);

  assertNoErrors(tracker);
});

test("作品ページのトラック行の … から末尾に追加すると、単独のトラックとして入る", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);
  const titles = await playWork(page);

  const row = page.locator(".mle-prv__trkrow").filter({ hasText: titles[0]! });
  await row.hover();
  await row.getByRole("button", { name: "その他の操作" }).click();
  await page.getByRole("menuitem", { name: "末尾に追加" }).click();
  await expect(page.getByRole("menu")).toHaveCount(0);

  await row.getByRole("button", { name: `${titles[0]!}を再生` }).click({ button: "right" });
  await expect(page.getByRole("menuitem", { name: "次に再生" })).toBeVisible();
  await page.keyboard.press("Escape");

  await barEntry(page).click();
  await expect.poll(() => rowTitles(page)).toEqual([...titles, titles[0]]);
  await expect(page.locator("[data-scope='toast'][data-part='root']")).toHaveCount(0);

  assertNoErrors(tracker);
});

test("キューはバーのボタンと Q で開き、Esc と外側で閉じる", async ({ page }) => {
  const tracker = trackErrors(page);
  await openApp(page);
  await playWork(page);

  await barEntry(page).click();
  await expect(queuePanel(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(queuePanel(page)).toHaveCount(0);
  await expect(barEntry(page)).toBeFocused();

  await page.keyboard.press("q");
  await expect(queuePanel(page)).toBeVisible();
  await expect(queuePanel(page).locator("[data-queue-row].is-now")).toBeFocused();
  await page.locator(".mle-addr").click({ position: { x: 500, y: 20 } });
  await expect(queuePanel(page)).toHaveCount(0);

  assertNoErrors(tracker);
});

test("キューの行で飛び、並べ替え、外せる", async ({ page }) => {
  const tracker = trackErrors(page);
  await openApp(page);
  const titles = await playWork(page);
  await barEntry(page).click();

  await queueRow(page, titles[3]!).click();
  await expect(page.locator(".mle-bar1__track")).toHaveText(titles[3]!);

  const last = queueRow(page, titles[5]!);
  await last.hover();
  await last
    .locator(".mle-queue__grip")
    .dragTo(queueRow(page, titles[4]!), { targetPosition: { x: 40, y: 4 } });
  await expect.poll(() => rowTitles(page)).toEqual([...titles.slice(0, 4), titles[5], titles[4]]);

  await queueRow(page, titles[0]!).hover();
  await queueRow(page, titles[0]!).getByRole("button", { name: "その他の操作" }).click();
  await page.getByRole("menuitem", { name: "キューから外す" }).click();
  await expect(queueRow(page, titles[0]!)).toHaveCount(0);

  await queuePanel(page)
    .locator(".mle-queue__head")
    .getByRole("button", { name: "その他の操作" })
    .click();
  await page.getByRole("menuitem", { name: /この後を外す/ }).click();
  await expect.poll(() => rowTitles(page)).toEqual(titles.slice(1, 4));
  await expect(page.locator("[data-scope='toast'][data-part='root']")).toHaveCount(0);

  assertNoErrors(tracker);
});
