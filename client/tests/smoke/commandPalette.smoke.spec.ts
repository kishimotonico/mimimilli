// Ctrl+K のパレット（ADR-0049）。開く場所・候補の順・行ごとの動き・一覧を絞る。
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { assertNoErrors, openApp, openPalette, searchButton, trackErrors } from "./support";

const palette = (page: Page) => page.locator(".mll-pal");
const paletteRows = (page: Page) =>
  palette(page).locator(".mll-pal__h, .mll-pal__it").allTextContents();

test("Ctrl+K はライブラリ・作品ページ・ファイル・値一覧の見出しの欄で開き、「＋タグ」の入力の中とダイアログが開いているときは開かない", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);

  await openPalette(page);
  await page.keyboard.press("Escape");
  await expect(palette(page)).toHaveCount(0);

  await page.getByRole("button", { name: "＋タグ", exact: true }).click();
  await page.getByPlaceholder("タグ名（-付きで NOT）").press("Control+k");
  await expect(palette(page)).toHaveCount(0);
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "条件", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "絞り込み" })).toBeVisible();
  await page.keyboard.press("Control+k");
  await expect(palette(page)).toHaveCount(0);
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "ファイル", exact: true }).click();
  await expect(page).toHaveURL(/\/files/);
  await openPalette(page);
  await page.keyboard.press("Escape");

  await page.goto("/library/by-cv");
  await page.locator(".mll-vsearch input").click();
  await openPalette(page);

  assertNoErrors(tracker);
});

test("候補はビュー → タグ → 作品 → 一覧を絞るの順に出て、タグの Enter は「すべて」＋そのタグ、Ctrl+Enter は保持しているライブラリに足す", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);
  await page.goto("/library/fav");

  const input = await openPalette(page);
  await input.fill("耳かき");
  await expect(palette(page).getByText("一覧を絞る", { exact: true })).toBeVisible();
  const headings = await palette(page).locator(".mll-pal__h").allTextContents();
  expect(headings).toEqual(["タグ", "作品", "一覧を絞る"]);
  await expect(palette(page).locator(".mll-pal__ft")).toContainText("『お気に入り』に足す");

  await page.keyboard.press("Control+Enter");
  await expect(palette(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/library\/fav\?.*tag=/);

  await openPalette(page).then((field) => field.fill("耳かき"));
  await expect(palette(page).getByText("一覧を絞る", { exact: true })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(palette(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/library\/all\?.*tag=/);
  expect((await paletteRows(page)).length).toBe(0);

  assertNoErrors(tracker);
});

test("「一覧を絞る」は保持しているライブラリのキーワードを置き換え、値一覧からは「すべて」を絞る", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);
  await page.goto("/library/fav");

  const input = await openPalette(page);
  await input.fill("耳かき -雨");
  await page.getByRole("option", { name: /『耳かき -雨』で絞る/ }).click();
  await expect(page).toHaveURL(/\/library\/fav\?kw=/);
  expect(new URL(page.url()).searchParams.get("kw")).toBe("耳かき -雨");

  await page.goto("/library/by-cv");
  await (await openPalette(page)).fill("耳かき");
  await page.getByRole("option", { name: /『耳かき』で絞る/ }).click();
  await expect(page).toHaveURL(/\/library\/all\?kw=/);

  assertNoErrors(tracker);
});

test("メニュー・行の右クリックのメニュー・ポップオーバーが開いていても、Ctrl+K で全部閉じてからパレットが開き、Esc で閉じるとフォーカスが引き金へ戻る", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);
  const openLayers = () =>
    page
      .locator(
        '[data-scope="menu"][data-part="content"]:not([inert]), [data-scope="popover"][data-part="content"]:not([inert]), [data-scope="select"][data-part="content"]:not([inert]), [data-scope="date-picker"][data-part="content"]:not([inert])',
      )
      .count();

  const sort = page.locator("button.mle-tool.is-compact").filter({ hasText: "追加日" });
  const chip = page.getByRole("button", { name: /^追加日: 7日以内（値を直す）/ });
  const triggers = [
    { url: "/library/all", open: () => sort.click(), trigger: sort },
    {
      url: "/library/all",
      open: () =>
        page.getByText("夜更けの図書室", { exact: false }).first().click({ button: "right" }),
      trigger: page.getByRole("button", { name: /^【ASMR】夜更けの図書室.*を選択/ }),
    },
    { url: "/library/all?added=7d", open: () => chip.click(), trigger: chip },
    {
      // 日付のカレンダー（ポップオーバーの上に開く層）にフォーカスがあるまま
      url: "/library/all?added=7d",
      open: async () => {
        await chip.click();
        await page.getByRole("button", { name: "始めの日付のカレンダー" }).click();
        await expect(page.getByRole("gridcell").first()).toBeVisible();
      },
      trigger: chip,
    },
  ];
  for (const { url, open, trigger } of triggers) {
    await page.goto(url);
    await expect(page.locator(".mll-results").first()).toBeVisible();
    await open();
    await expect.poll(openLayers).toBeGreaterThan(0);

    await openPalette(page);
    await expect.poll(openLayers).toBe(0);
    await page.keyboard.press("Escape");
    await expect(palette(page)).toHaveCount(0);
    await expect(trigger).toBeFocused();
  }

  assertNoErrors(tracker);
});

test("トップバーの再生中の表示は、空いた幅いっぱいまで広がり、長いトラック名は省略表示になる", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await page.setViewportSize({ width: 1100, height: 800 });
  await openApp(page);
  await page.getByText("夜更けの図書室", { exact: false }).first().dblclick();
  const pulse = page.locator(".mll-bar__pulse");
  await expect(pulse).toBeVisible();
  await pulse.locator(".lbl").evaluate((label) => {
    label.textContent = "とても長いトラック名のテスト ".repeat(8);
  });

  const search = searchButton(page);
  const pulseBox = (await pulse.boundingBox())!;
  const searchBox = (await search.boundingBox())!;
  expect(pulseBox.x + pulseBox.width).toBeLessThanOrEqual(searchBox.x);
  expect(pulseBox.width).toBeGreaterThan(400);
  const truncated = await pulse
    .locator(".lbl")
    .evaluate((label) => label.scrollWidth > label.clientWidth);
  expect(truncated).toBe(true);

  assertNoErrors(tracker);
});
