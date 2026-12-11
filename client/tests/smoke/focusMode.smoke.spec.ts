import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { assertNoErrors, focusMode, openApp, openFocusFromBar, trackErrors } from "./support";

const railRow = (page: Page, name: string | RegExp) =>
  page
    .locator(".mll-sidebar")
    .getByRole("button", typeof name === "string" ? { name, exact: true } : { name });
const path = (page: Page) => {
  const url = new URL(page.url());
  return `${url.pathname}${url.search}`;
};

async function playFirstWork(page: Page) {
  await page.getByText("ツンデレ後輩ちゃんの秘密のお世話ボイス", { exact: false }).click();
  await page.locator(".mle-prv").getByRole("button", { name: "最初から再生" }).click();
  await expect(page.locator(".mle-bar1")).toBeVisible();
}

test("右ペインを開いたまま集中モードに入り、Esc は集中モードだけを閉じて右ペインと URL を残す", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);
  await playFirstWork(page);
  const libraryPath = path(page);
  expect(libraryPath).toMatch(/[?&]work=/);

  await openFocusFromBar(page);
  expect(path(page)).toBe(libraryPath);

  await page.keyboard.press("Escape");
  await expect(focusMode(page)).toHaveCount(0);
  expect(path(page)).toBe(libraryPath);
  await expect(page.locator(".mle-prv")).toBeVisible();
  await expect(page.locator(".mle-bar1").getByRole("button", { name: "集中モード" })).toBeFocused();

  assertNoErrors(tracker);
});

test("お気に入り → CV別 → 集中モード → ⤡ → 戻る でお気に入りに着き、ブラウザの戻るでも閉じる", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);
  await playFirstWork(page);

  await railRow(page, /^お気に入り/).click();
  const favoritePath = path(page);
  await railRow(page, "CV別").click();
  await expect(page).toHaveURL(/\/library\/by-cv$/);

  await openFocusFromBar(page);
  await page.getByRole("button", { name: "集中モードを出る" }).click();
  await expect(focusMode(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/library\/by-cv$/);
  await expect(railRow(page, "CV別")).toHaveAttribute("aria-current", "true");

  await openFocusFromBar(page);
  await page.goBack();
  await expect(focusMode(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/library\/by-cv$/);

  await page.goBack();
  await expect.poll(() => path(page)).toBe(favoritePath);

  assertNoErrors(tracker);
});

test("開いたまま再読み込みしても、再生していなければ履歴を1件戻って外す", async ({ page }) => {
  const tracker = trackErrors(page);
  await openApp(page);
  await playFirstWork(page);
  await railRow(page, "CV別").click();
  await expect(page).toHaveURL(/\/library\/by-cv$/);

  await openFocusFromBar(page);
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.locator(".mll-sidebar")).toBeVisible({ timeout: 20_000 });
  await expect(focusMode(page)).toHaveCount(0);
  await expect.poll(() => path(page)).toBe("/library/by-cv");

  assertNoErrors(tracker);
});

test("ポップアップの ⤢ から、作品ページの上にもトップバーごと全面に重なり、下の画面とポップアップは操作できない", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);
  await playFirstWork(page);
  await page.locator(".mle-bar1").getByRole("button", { name: "ポップアップ" }).click();
  await page.locator(".mle-popup").getByRole("button", { name: "作品ページ" }).click();
  await expect(page).toHaveURL(/\/work\/[^?]+$/);
  const workUrl = page.url();

  await page.locator(".mle-popup").getByRole("button", { name: "集中モード" }).click();
  await expect(focusMode(page)).toBeVisible();
  expect(page.url()).toBe(workUrl);

  const topBarCovered = await page.evaluate(() => {
    const bar = document.querySelector(".mll-bar")!.getBoundingClientRect();
    const hit = document.elementFromPoint(bar.left + bar.width / 2, bar.top + bar.height / 2);
    return hit?.closest(".mle-focus") !== null;
  });
  expect(topBarCovered).toBe(true);
  await expect(page.locator(".mle-frame")).toHaveAttribute("inert", "");
  await expect(page.locator(".mle-popup")).toBeAttached();
  expect(await page.locator(".mle-popup").evaluate((el) => el.closest("[inert]") !== null)).toBe(
    true,
  );

  await page.keyboard.press("Escape");
  await expect(focusMode(page)).toHaveCount(0);
  expect(page.url()).toBe(workUrl);
  await expect(
    page.locator(".mle-popup").getByRole("button", { name: "集中モード" }),
  ).toBeFocused();

  assertNoErrors(tracker);
});

test("カバーは拡大クロップされてページに漏れない", async ({ page }) => {
  const tracker = trackErrors(page);
  await openApp(page);
  await playFirstWork(page);
  await openFocusFromBar(page);

  const cover = page.locator(".mle-focus__cover");
  await expect(cover).toBeVisible();
  const viewport = page.viewportSize()!;
  const contentBox = await cover.locator(":scope > *").first().boundingBox();
  expect(contentBox).not.toBeNull();
  expect(contentBox!.width > viewport.width || contentBox!.height > viewport.height).toBe(true);
  expect(await cover.evaluate((el) => getComputedStyle(el).overflow)).toBe("hidden");
  const hasPageOverflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth > document.documentElement.clientWidth ||
      document.documentElement.scrollHeight > document.documentElement.clientHeight,
  );
  expect(hasPageOverflow).toBe(false);

  assertNoErrors(tracker);
});

test("音量スライダーを掴んでスライダーの外で離しても、再生状態は変わらない", async ({ page }) => {
  const tracker = trackErrors(page);
  await openApp(page);
  await playFirstWork(page);
  await openFocusFromBar(page);

  const minis = page.locator(".mle-focus__minicontrols");
  const viewport = page.viewportSize()!;
  await page.mouse.move(viewport.width / 2, viewport.height / 2);
  await expect(minis.getByRole("button", { name: "一時停止", exact: true })).toBeVisible();

  const thumb = minis.getByRole("slider", { name: "音量" });
  const box = (await thumb.boundingBox())!;
  const startX = box.x + box.width / 2;
  const startY = box.y + box.height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX + 40, startY, { steps: 4 });
  await page.mouse.move(viewport.width - 4, startY - 200, { steps: 6 });
  await page.mouse.up();

  await expect(thumb).toHaveAttribute("aria-valuenow", "100");
  await expect(minis.getByRole("button", { name: "一時停止", exact: true })).toBeVisible();
  assertNoErrors(tracker);
});

test("バーの ⤢ で開いた直後に Space で再生と一時停止が切り替わり、→ で10秒シークする", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);
  await playFirstWork(page);
  await openFocusFromBar(page);
  await expect(focusMode(page)).toBeFocused();

  const viewport = page.viewportSize()!;
  await page.mouse.move(viewport.width / 2, viewport.height / 2);
  const minis = page.locator(".mle-focus__minicontrols");
  await expect(minis.getByRole("button", { name: "一時停止", exact: true })).toBeVisible();

  await page.keyboard.press("Space");
  await expect(minis.getByRole("button", { name: "再生", exact: true })).toBeVisible();
  await expect(focusMode(page)).toBeVisible();

  const seek = page.getByTestId("focus-seek-row").getByRole("slider").first();
  const before = Number(await seek.getAttribute("aria-valuenow"));
  await page.keyboard.press("ArrowRight");
  await expect
    .poll(async () => Number(await seek.getAttribute("aria-valuenow")))
    .toBeGreaterThan(before + 5);
  await expect(focusMode(page)).toBeVisible();

  assertNoErrors(tracker);
});

test("再生エラーの通知は操作のない間も隠れず、再試行・閉じるが集中モードを開いたまま効く", async ({
  page,
}) => {
  await openApp(page);
  await page.route("**/media/audio/**", (route) => route.abort());
  await playFirstWork(page);
  await openFocusFromBar(page);

  const notice = focusMode(page).getByRole("status");
  await expect(notice).toBeVisible();
  await expect(focusMode(page)).toHaveAttribute("data-idle", "true", { timeout: 10_000 });
  await expect(notice).toBeVisible();
  await expect(notice).toHaveCSS("opacity", "1");

  await notice.getByRole("button", { name: "閉じる" }).click();
  await expect(notice).toHaveCount(0);
  await expect(focusMode(page)).toBeVisible();
});

test("速度メニューを開いた Esc はメニューだけを閉じ、次の Esc で集中モードが閉じる", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);
  await playFirstWork(page);
  await openFocusFromBar(page);

  const viewport = page.viewportSize()!;
  await page.mouse.move(viewport.width / 2, viewport.height / 2);
  await page
    .locator(".mle-focus__minicontrols")
    .getByRole("button", { name: /^再生速度/ })
    .click();
  await expect(page.getByRole("menu")).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(focusMode(page)).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(focusMode(page)).toHaveCount(0);

  assertNoErrors(tracker);
});

test("Esc は前面から順に、キューのメニュー → キューのパネル → 集中モードの順で閉じる", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);
  await playFirstWork(page);
  await openFocusFromBar(page);

  const viewport = page.viewportSize()!;
  await page.mouse.move(viewport.width / 2, viewport.height / 2);
  await page.locator(".mle-focus__minicontrols [data-queue-entry]").click();
  const panel = page.locator("[data-queue-panel]:not([inert])");
  await expect(panel).toBeVisible();
  await panel.locator(".mle-queue__head").getByRole("button", { name: "その他の操作" }).click();
  await expect(page.getByRole("menu")).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(panel).toBeVisible();
  await expect(focusMode(page)).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(focusMode(page)).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(focusMode(page)).toHaveCount(0);

  assertNoErrors(tracker);
});

test("キューのパネルを開いたまま面を押すとパネルだけが閉じて再生は切り替わらず、出るボタンは閉じたうえで効く", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);
  await playFirstWork(page);
  await openFocusFromBar(page);
  const playing = page.locator('.mle-bar1 [aria-label="一時停止"]');
  await expect(playing).toHaveCount(1);

  const viewport = page.viewportSize()!;
  const openPanel = async () => {
    await page.mouse.move(viewport.width / 2, viewport.height / 2);
    await page.locator(".mle-focus__minicontrols [data-queue-entry]").click();
    await expect(page.locator("[data-queue-panel]:not([inert])")).toBeVisible();
  };
  const panel = page.locator("[data-queue-panel]");

  await openPanel();
  await page.mouse.click(viewport.width * 0.2, viewport.height * 0.5);
  await expect(panel).toHaveCount(0);
  await expect(playing).toHaveCount(1);

  await page.mouse.click(viewport.width * 0.2, viewport.height * 0.5);
  await expect(playing).toHaveCount(0);

  await openPanel();
  await page.getByRole("button", { name: "集中モードを出る" }).click();
  await expect(panel).toHaveCount(0);
  await expect(focusMode(page)).toHaveCount(0);

  assertNoErrors(tracker);
});

test("ダイアログがあるあいだの Esc はダイアログだけを閉じ、Space で再生も切り替わらない", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);
  await playFirstWork(page);
  await openFocusFromBar(page);

  // 集中モードの間は下の画面が inert なので、履歴の操作で集中モードを開いたままダイアログがある状態を作る
  await page.evaluate(() => window.history.back());
  await expect(focusMode(page)).toHaveCount(0);
  await page.getByRole("button", { name: "設定" }).click();
  const dialog = page.getByRole("dialog", { name: "設定" });
  await expect(dialog).toBeVisible();
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
  await page.keyboard.press("Space");
  await expect(page.locator('.mle-bar1 [aria-label="一時停止"]')).toHaveCount(1);

  // モーダルのダイアログが外を aria-hidden にするので、ロールでなくクラスで見る
  const surface = page.locator(".mle-focus");
  await page.evaluate(() => window.history.forward());
  await expect(surface).toBeVisible();
  await expect(dialog).toBeVisible();

  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(surface).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(focusMode(page)).toHaveCount(0);

  assertNoErrors(tracker);
});
