// ツールチップ（Ark UI の Tooltip を共有 Root で出す）の動作確認。
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { assertNoErrors, openApp, openNowPlayingFromBar, trackErrors } from "./support";

const tooltip = (page: Page) => page.getByRole("tooltip");

test("ツールチップ: 400ms 後に濃い小さいチップで出る", async ({ page }) => {
  const tracker = trackErrors(page);
  await openApp(page);

  await page.getByRole("button", { name: "サイドバー", exact: true }).hover();
  await expect(tooltip(page)).toContainText("サイドバー");
  await expect(tooltip(page).locator("kbd")).toHaveCount(2);

  const style = await tooltip(page).evaluate((el) => {
    const probe = document.createElement("div");
    probe.style.background = "var(--ink-0)";
    document.body.append(probe);
    const ink = getComputedStyle(probe).backgroundColor;
    probe.remove();
    const cs = getComputedStyle(el);
    return { bg: cs.backgroundColor, ink, maxWidth: cs.maxWidth, whiteSpace: cs.whiteSpace };
  });
  expect(style.bg).toBe(style.ink);
  expect(style.maxWidth).toBe("240px");
  expect(style.whiteSpace).toBe("pre-line");

  assertNoErrors(tracker);
});

test("ツールチップ: 層のトリガーでは、層を開いたあと戻っても・Esc で閉じてフォーカスが戻っても出ない", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);

  const trigger = page.getByRole("button", { name: "ソート", exact: true });
  await trigger.hover();
  await expect(tooltip(page)).toHaveText(/^並び順: /);

  await trigger.click();
  await expect(page.getByRole("menu")).toBeVisible();
  await expect(tooltip(page)).toHaveCount(0);

  await page.getByRole("button", { name: "リスト", exact: true }).hover();
  await trigger.hover();
  await page.waitForTimeout(700);
  await expect(tooltip(page)).toHaveCount(0);

  await page.mouse.move(600, 400);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toBeHidden();
  await expect(trigger).toBeFocused();
  await page.waitForTimeout(700);
  await expect(tooltip(page)).toHaveCount(0);

  assertNoErrors(tracker);
});

test("ツールチップ: 没入モードでは反転し、表示中の Esc は層を閉じる", async ({ page }) => {
  const tracker = trackErrors(page);
  await openApp(page);

  await page.getByText("ツンデレ後輩ちゃんの秘密のお世話ボイス", { exact: false }).click();
  await page.locator(".mle-prv").getByRole("button", { name: "最初から再生" }).click();
  await openNowPlayingFromBar(page);
  await page.getByRole("button", { name: "没入モードにする" }).click();
  await expect(page.locator(".mle-nowplaying__immersive")).toBeVisible();

  await page.getByRole("button", { name: "通常表示に戻す" }).hover();
  await expect(tooltip(page)).toHaveAttribute("data-tone", "inverse");
  await expect(tooltip(page).locator("kbd")).toHaveCount(0);

  await page.keyboard.press("Escape");
  await expect(page.locator(".mle-layer")).toBeHidden();
  await expect(tooltip(page)).toHaveCount(0);

  assertNoErrors(tracker);
});

test("ツールチップ: ファイルモードでは無効のリスト・グリッドに理由が出る", async ({ page }) => {
  const tracker = trackErrors(page);
  await openApp(page);

  await page.getByRole("button", { name: "ファイル", exact: true }).click();
  const list = page.getByRole("button", { name: "リスト", exact: true });
  await expect(list).toBeDisabled();
  await list.hover();
  await expect(tooltip(page)).toHaveText("ファイルモードはカラム表示のみ");

  assertNoErrors(tracker);
});

test("ツールチップ: 表示中の Esc はインライン編集の取り消しにも届く", async ({ page }) => {
  const tracker = trackErrors(page);
  await openApp(page);

  await page.getByRole("button", { name: "設定", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "設定" });
  await dialog.getByRole("button", { name: /^CV\s*cv\// }).click();
  const input = dialog.getByLabel("「cv」のラベル");
  await expect(input).toBeFocused();

  await dialog.getByText("保護", { exact: true }).first().hover();
  await expect(tooltip(page)).toHaveText("削除・編集の前に確認する");

  await page.keyboard.press("Escape");
  await expect(input).toHaveCount(0);
  await expect(dialog).toBeVisible();
  await expect(tooltip(page)).toHaveCount(0);

  assertNoErrors(tracker);
});
