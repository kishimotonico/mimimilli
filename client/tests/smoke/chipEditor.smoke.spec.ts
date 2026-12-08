// チップのポップオーバー（ChipEditor）と日付の選択肢（ADR-0049）。
import { expect, test } from "./fixtures";
import { assertNoErrors, openApp, trackErrors } from "./support";

const chip = (page: import("@playwright/test").Page, name: RegExp) =>
  page.getByRole("button", { name });

test("追加日の日数を直すと、チップが変わり、履歴は1つだけ積まれる", async ({ page }) => {
  const tracker = trackErrors(page);
  await openApp(page);
  await page.goto("/library/all?added=30d");
  await expect(chip(page, /^追加日: 30日以内（値を直す）/)).toBeVisible();
  const before = await page.evaluate(() => history.length);

  await chip(page, /^追加日: 30日以内（値を直す）/).click();
  const days = page.getByRole("textbox", { name: "日以内の日数" });
  await days.fill("7");
  await days.press("Enter");

  await expect(chip(page, /^追加日: 7日以内（値を直す）/)).toBeVisible();
  expect(new URL(page.url()).searchParams.get("added")).toBe("7d");
  await expect(page.getByRole("radiogroup")).toHaveCount(0);
  expect(await page.evaluate(() => history.length)).toBe(before + 1);

  assertNoErrors(tracker);
});

test("日付の範囲はカレンダーから選べ、始めが終わりより後だと枠が danger になって効かない", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);
  await page.goto("/library/all?added=7d");
  await chip(page, /^追加日: 7日以内（値を直す）/).click();

  // 日付は固定（2026-05-29）なので、カレンダーは 2026年5月から開く
  await page.getByRole("button", { name: "始めの日付のカレンダー" }).click();
  // Esc はカレンダーだけを閉じ、選択肢（親のポップオーバー）は残る
  await expect(page.getByRole("gridcell", { name: /5月15日/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("gridcell", { name: /5月15日/ })).toHaveCount(0);
  await expect(page.getByRole("radiogroup")).toBeVisible();

  await page.getByRole("button", { name: "始めの日付のカレンダー" }).click();
  await page.getByRole("gridcell", { name: /5月15日/ }).click();
  await expect(page.getByRole("textbox", { name: "始めの日付" })).toHaveValue("2026/05/15");
  await expect.poll(() => new URL(page.url()).searchParams.get("added")).toBe("2026-05-15~");

  const to = page.getByRole("textbox", { name: "終わりの日付" });
  await to.fill("20260501");
  await to.press("Enter");
  await expect(to).toHaveAttribute("aria-invalid", "true");
  expect(new URL(page.url()).searchParams.get("added")).toBe("2026-05-15~");

  assertNoErrors(tracker);
});

test("最近使った値は、閉じたときに記録され、再読み込みしても残る", async ({ page }) => {
  const tracker = trackErrors(page);
  // openApp は起動のたびに localStorage を空にするので使わず、直接開く
  await page.goto("/library/all?added=30d", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".mll-sidebar")).toBeVisible();
  await chip(page, /^追加日: 30日以内（値を直す）/).click();
  await page.getByRole("textbox", { name: "日以内の日数" }).fill("12");
  await page.keyboard.press("Escape");
  await expect(chip(page, /^追加日: 12日以内（値を直す）/)).toBeVisible();

  await page.reload({ waitUntil: "domcontentloaded" });
  await chip(page, /^追加日: 12日以内（値を直す）/).click();

  await expect(page.locator(".mll-ce__recent-item")).toHaveText(["12日以内"]);

  assertNoErrors(tracker);
});

test("下書きを打ったまま、そのチップの × を押すと、下書きは効かせず、履歴は外す1手だけ", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);
  await page.goto("/library/all?added=7d");
  await chip(page, /^追加日: 7日以内（値を直す）/).click();
  const days = page.getByRole("textbox", { name: "日以内の日数" });
  await days.click();
  await days.press("Control+a");
  await days.pressSequentially("88");
  expect(new URL(page.url()).searchParams.get("added")).toBe("7d");
  const before = await page.evaluate(() => history.length);

  // 本物のマウスの順（pointerdown → しばらくして pointerup → click）で押す。locator.click() では外のクリックの判定が間に合わない
  const remove = await page.getByRole("button", { name: "追加日: 7日以内を解除" }).boundingBox();
  await page.mouse.move(remove!.x + remove!.width / 2, remove!.y + remove!.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(100);
  await page.mouse.up();

  await expect(page.getByRole("button", { name: /^追加日/ })).toHaveCount(0);
  expect(new URL(page.url()).searchParams.has("added")).toBe(false);
  expect(await page.evaluate(() => history.length)).toBe(before + 1);
  await page.goBack();
  expect(new URL(page.url()).searchParams.get("added")).toBe("7d");

  assertNoErrors(tracker);
});
