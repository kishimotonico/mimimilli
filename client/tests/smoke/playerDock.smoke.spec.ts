import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { assertNoErrors, openApp, trackErrors } from "./support";

const WORK_TITLE = "ツンデレ後輩ちゃんの秘密のお世話ボイス";

async function playFirstWork(page: Page) {
  await page.getByText(WORK_TITLE, { exact: false }).click();
  await page.locator(".mle-prv").getByRole("button", { name: "最初から再生" }).click();
  await expect(page.locator(".mle-bar1")).toBeVisible();
}

function parseClock(text: string): number {
  return text.split(":").reduce((sec, part) => sec * 60 + Number(part), 0);
}

async function backToLibrary(page: Page) {
  await page.goBack();
  await expect(page).toHaveURL(/\/library\//);
}

test("バーの作品名・ポップアップの ↗ と作品名・トップバーの再生中表示から、再生中の作品ページへ移る", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);
  await playFirstWork(page);

  await page.locator(".mle-bar1").getByRole("button", { name: WORK_TITLE }).click();
  await expect(page).toHaveURL(/\/work\/[^?]+$/);
  const workUrl = page.url();
  await expect(page.locator(".mle-popup")).toHaveCount(0);
  await backToLibrary(page);

  await page.locator(".mll-bar__pulse").click();
  expect(page.url()).toBe(workUrl);
  await backToLibrary(page);

  await page.locator(".mle-bar1").getByRole("button", { name: "ポップアップ" }).click();
  const popup = page.locator(".mle-popup");
  await expect(popup).toBeVisible();
  await expect(popup.getByRole("button", { name: "再生を終える" })).toHaveCount(0);
  await expect(popup.getByRole("button", { name: "再生中の作品を表示" })).toHaveCount(0);

  await popup.getByRole("button", { name: "作品ページ" }).click();
  expect(page.url()).toBe(workUrl);
  await backToLibrary(page);

  await popup.getByRole("button", { name: WORK_TITLE }).click();
  expect(page.url()).toBe(workUrl);

  await popup.getByRole("button", { name: "バー" }).click();
  await expect(page.locator(".mle-bar1")).toBeVisible();

  assertNoErrors(tracker);
});

test("再生オプションで A-B を設定するとボタンが点灯しシークに印と区間が出て、解除と左右の入れ替えができる", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);
  await playFirstWork(page);
  await page.locator(".mle-bar1").getByRole("button", { name: "ポップアップ" }).click();
  const popup = page.locator(".mle-popup");
  const options = popup.getByRole("button", { name: "再生オプション" });
  await expect(options).not.toHaveClass(/is-on/);

  await options.click();
  const menu = page.getByRole("menu");
  await expect(menu.getByText("A-B リピート")).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: "解除" })).toHaveAttribute("data-disabled", "");
  const itemA = menu.getByRole("menuitem", { name: /A を設定/ });
  await itemA.click();
  await expect(menu).toBeVisible();
  await expect(itemA.locator("svg")).toBeVisible();
  const clockA = (await itemA.innerText()).trim().match(/(\d+(?::\d{2})+)$/)?.[1];
  expect(clockA).toBeDefined();
  const pointA = parseClock(clockA!);
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  const seek = popup.getByRole("slider", { name: "再生位置" });
  await seek.focus();
  await expect(seek).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect
    .poll(async () => Number(await seek.getAttribute("aria-valuenow")))
    .toBeGreaterThan(pointA + 1);
  await options.click();
  await menu.getByRole("menuitem", { name: /B を設定/ }).click();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);

  await expect(options).toHaveClass(/is-on/);
  await expect(popup.locator(".mle-ab-mark")).toHaveCount(2);
  await expect(popup.locator(".mle-ab-range")).toHaveCount(1);

  await options.click();
  await page.getByRole("menuitem", { name: "解除" }).click();
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(popup.locator(".mle-ab-mark")).toHaveCount(0);
  await expect(options).not.toHaveClass(/is-on/);

  await options.click();
  await page.getByRole("menuitemcheckbox", { name: "左右を入れ替え" }).click();
  await expect(options).toHaveClass(/is-on/);
  await options.click();
  await expect(page.getByRole("menuitemcheckbox", { name: "左右を入れ替え" })).toHaveAttribute(
    "aria-checked",
    "true",
  );

  assertNoErrors(tracker);
});

test("バーの音量ポップオーバー: サムを掴んでポップオーバーの外で離しても閉じない", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);
  await playFirstWork(page);
  await page.getByRole("button", { name: /^音量 \d+%$/ }).click();

  const thumb = page.locator(".mle-bar1__volpop").getByRole("slider", { name: "音量" });
  await expect(thumb).toBeFocused();
  const box = (await thumb.boundingBox())!;
  const startX = box.x + box.width / 2;
  const startY = box.y + box.height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX - 40, startY, { steps: 4 });
  await page.mouse.move(startX - 400, startY - 300, { steps: 6 });
  await page.mouse.up();

  await expect(thumb).toHaveAttribute("aria-valuenow", "0");
  await page.keyboard.press("ArrowRight");
  await expect(thumb).toHaveAttribute("aria-valuenow", "1");
  assertNoErrors(tracker);
});
