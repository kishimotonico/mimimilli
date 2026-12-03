import { expect, test } from "./fixtures";
import { assertNoErrors, openApp, trackErrors, openNowPlayingFromBar } from "./support";

test("再生中の層: 通常モードのトラックリストが多数トラックでも内部スクロールで最後まで到達できる", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);

  await page.getByText("辺境の魔法使いと旅する日々", { exact: false }).click();
  await page
    .locator(".mle-prv")
    .getByRole("button", { name: /^(最初から再生|続きから再生)$/ })
    .click();
  await openNowPlayingFromBar(page);

  const body = page.locator(".mle-nowplaying__body");
  await expect(body).toBeVisible();
  const bodyBox = await body.boundingBox();
  const viewport = page.viewportSize()!;
  expect(bodyBox).not.toBeNull();
  // AC1回帰ガード: 通常表示の本文がビューポート内に収まる（中間 motion.div の高さ未指定で
  // ビューポートを超えて伸び、外側 overflow:hidden で後半が切り落とされる不具合の再発防止）。
  expect(bodyBox!.y + bodyBox!.height).toBeLessThanOrEqual(viewport.height + 1);

  const tracks = page.locator(".mle-nowplaying__right button");
  await expect(tracks).toHaveCount(20);
  const lastTrack = tracks.last();
  await lastTrack.scrollIntoViewIfNeeded();
  await expect(lastTrack).toBeInViewport();

  assertNoErrors(tracker);
});

test("再生中の層: ダイアログ存在下ではEscで最前面のdialogだけが閉じ、dialogが消えた後のEscで層が閉じ、没入の設定は維持される", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);

  await page.getByText("ツンデレ後輩ちゃんの秘密のお世話ボイス", { exact: false }).click();
  await page.locator(".mle-prv").getByRole("button", { name: "最初から再生" }).click();
  await openNowPlayingFromBar(page);
  await page.getByRole("button", { name: "没入モードにする" }).click();
  await expect(page.locator(".mle-nowplaying__immersive-cover")).toBeVisible();

  // ブラウザの戻る/進む（没入中は TopBar が inert 化されておりUI操作できないため、
  // ブラウザの履歴API自体を使う。UIのinert化を経由しない履歴遷移で、層を開いたまま
  // モーダルを開いた状態を作る）。
  await page.evaluate(() => window.history.back());
  await expect(page.locator(".mle-layer")).toHaveCount(0);

  await page.getByRole("button", { name: "設定" }).click();
  await expect(page.getByRole("dialog", { name: "設定" })).toBeVisible();

  await page.evaluate(() => window.history.forward());
  await expect(page.locator(".mle-nowplaying__immersive-cover")).toBeVisible();
  await expect(page.getByRole("dialog", { name: "設定" })).toBeVisible();

  // 1回目のEscは最前面のdialogだけを閉じ、層と没入は維持される。
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "設定" })).toHaveCount(0);
  await expect(page.locator(".mle-nowplaying__immersive-cover")).toBeVisible();

  // dialogが消えた後の2回目のEscで層が閉じる。没入の設定は変わらない。
  await page.keyboard.press("Escape");
  await expect(page.locator(".mle-layer")).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("mimimilli:nowPlayingViewMode"))).toBe(
    JSON.stringify("immersive"),
  );

  assertNoErrors(tracker);
});

test("ダイアログ表示中は、フォーカスが BODY でも Space で再生が切り替わらず、退出中の2回目の Esc で層が閉じない", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);

  await page.getByText("ツンデレ後輩ちゃんの秘密のお世話ボイス", { exact: false }).click();
  await page.locator(".mle-prv").getByRole("button", { name: "最初から再生" }).click();
  await openNowPlayingFromBar(page);
  const pauseButton = page.locator('.mle-layer [aria-label="一時停止"]').first();

  await page.evaluate(() => window.history.back());
  await expect(page.locator(".mle-layer")).toHaveCount(0);
  await page.getByRole("button", { name: "設定" }).click();
  const dialog = page.getByRole("dialog", { name: "設定" });
  await expect(dialog).toBeVisible();
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
  await page.keyboard.press("Space");
  await expect(page.locator('.mle-bar1 [aria-label="一時停止"]')).toHaveCount(1);

  await page.evaluate(() => window.history.forward());
  await expect(page.locator(".mle-layer")).toHaveCount(1);
  await expect(pauseButton).toHaveCount(1);

  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.locator(".mle-layer")).toHaveCount(1);

  assertNoErrors(tracker);
});

test("バーの音量ポップオーバー: サムを掴んでポップオーバーの外で離しても閉じない", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);

  await page.getByText("ツンデレ後輩ちゃんの秘密のお世話ボイス", { exact: false }).click();
  await page.locator(".mle-prv").getByRole("button", { name: "最初から再生" }).click();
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
