import { expect, test } from "./fixtures";
import { assertNoErrors, openApp, trackErrors, openNowPlayingFromBar } from "./support";

test("再生中の層: 没入モードでカバーが拡大クロップされてページに漏れず、シーク行の位置がモード切替前後で不変", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);

  await page.getByText("ツンデレ後輩ちゃんの秘密のお世話ボイス", { exact: false }).click();
  await page.locator(".mle-prv").getByRole("button", { name: "最初から再生" }).click();
  await openNowPlayingFromBar(page);

  const seekRow = page.locator(".mle-nowplaying__seek");
  await expect(seekRow).toBeVisible();
  const rectBefore = await seekRow.boundingBox();
  expect(rectBefore).not.toBeNull();

  await page.getByRole("button", { name: "没入モードにする" }).click();
  const cover = page.locator(".mle-nowplaying__immersive-cover");
  await expect(cover).toBeVisible();

  // カバーは拡大（scale）してから親の overflow: hidden でクロップする設計。
  // (1) 中身（img またはプレースホルダー svg）がビューポートより実際にはみ出している
  //     こと（拡大が効いている証拠。等倍に退行したら失敗する）
  // (2) クロップの器（.mle-nowplaying__immersive-cover）が overflow: hidden である
  //     こと（クロップ機構そのものの証拠）
  // (3) それでもページ全体にスクロールを生まないこと（漏れていない証拠）
  const viewport = page.viewportSize()!;
  const coverContent = cover.locator(":scope > *").first();
  const contentBox = await coverContent.boundingBox();
  expect(contentBox).not.toBeNull();
  expect(contentBox!.width > viewport.width || contentBox!.height > viewport.height).toBe(true);

  const coverOverflow = await cover.evaluate((el) => getComputedStyle(el).overflow);
  expect(coverOverflow).toBe("hidden");

  const hasPageOverflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth > document.documentElement.clientWidth ||
      document.documentElement.scrollHeight > document.documentElement.clientHeight,
  );
  expect(hasPageOverflow).toBe(false);

  // シーク行は同一DOMノードのまま、位置・寸法が変わらない（AC7）。
  const rectDuringImmersive = await seekRow.boundingBox();
  expect(rectDuringImmersive).toEqual(rectBefore);

  await page.getByRole("button", { name: "通常表示に戻す" }).click();
  await expect(page.locator(".mle-nowplaying__body")).toBeVisible();
  const rectAfter = await seekRow.boundingBox();
  expect(rectAfter).toEqual(rectBefore);

  assertNoErrors(tracker);
});

test("没入モード: 音量スライダーを掴んでスライダーの外で離しても、再生状態は変わらない", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);

  await page.getByText("ツンデレ後輩ちゃんの秘密のお世話ボイス", { exact: false }).click();
  await page.locator(".mle-prv").getByRole("button", { name: "最初から再生" }).click();
  await openNowPlayingFromBar(page);
  await page.getByRole("button", { name: "没入モードにする" }).click();
  await expect(page.locator(".mle-nowplaying__immersive-cover")).toBeVisible();

  const minis = page.locator(".mle-nowplaying__immersive-minicontrols");
  const viewport = page.viewportSize()!;
  await page.mouse.move(viewport.width / 2, viewport.height / 2);
  const pause = minis.getByRole("button", { name: "一時停止" });
  await expect(pause).toBeVisible();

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
  await expect(minis.getByRole("button", { name: "一時停止" })).toBeVisible();
  assertNoErrors(tracker);
});
