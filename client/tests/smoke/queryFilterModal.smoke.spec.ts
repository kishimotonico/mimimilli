// 条件のモーダル（ADR-0049）。件数が適用後の一覧と一致すること、幅が違っても操作の列がそろうこと。
import { expect, test } from "./fixtures";
import { assertNoErrors, openApp, trackErrors } from "./support";

test("モーダルの件数は、適用後の一覧の件数と一致する", async ({ page }) => {
  const tracker = trackErrors(page);
  await openApp(page);
  await page.goto("/library/all");
  await page.getByRole("button", { name: "条件", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "絞り込み" });
  await dialog
    .getByRole("radiogroup", { name: "お気に入り" })
    .getByRole("radio", { name: "あり" })
    .click();

  const count = dialog.locator(".mll-qf__count");
  await expect(count).not.toHaveAttribute("data-stale", "true");
  const modalCount = ((await count.textContent()) ?? "").replace(/\D/g, "");
  await dialog.getByRole("button", { name: "適用" }).click();

  await expect(page.getByRole("dialog", { name: "絞り込み" })).toHaveCount(0);
  await expect(page.locator(".mll-tagband__count")).toContainText(modalCount);
  assertNoErrors(tracker);
});

for (const width of [400, 1100]) {
  test(`幅 ${width} で、操作の枠は左端・幅・高さがそろい、右端の × の列も固定される`, async ({
    page,
  }) => {
    const tracker = trackErrors(page);
    await page.setViewportSize({ width, height: 800 });
    await openApp(page);
    await page.goto("/library/all?added=7d&len=10~30&fav=1");
    await page.getByRole("button", { name: "条件", exact: true }).click();
    await page.waitForSelector(".mll-qf");
    // 開く演出（scale 0.96→1）の途中だと、幅が 139.5 などの小数で測れてしまう
    await expect
      .poll(() =>
        page.evaluate(() => {
          const transform = getComputedStyle(document.querySelector("[role=dialog]")!).transform;
          return transform === "none" || transform === "matrix(1, 0, 0, 1, 0, 0)";
        }),
      )
      .toBe(true);

    const boxes = await page.evaluate(() =>
      [".mll-qf__vb", ".mll-qf__len", ".mll-toggle"].flatMap((selector) =>
        [...document.querySelectorAll(selector)].map((element) => {
          const rect = element.getBoundingClientRect();
          return { left: rect.left, width: rect.width, height: rect.height };
        }),
      ),
    );
    expect(boxes.length).toBeGreaterThanOrEqual(5);
    for (const box of boxes) {
      expect(box.left).toBeCloseTo(boxes[0]!.left, 0);
      expect(box.width).toBeCloseTo(140, 0);
      expect(box.height).toBeCloseTo(28, 0);
    }
    const xs = await page.evaluate(() =>
      [...document.querySelectorAll(".mll-qf__x")].map(
        (element) => element.getBoundingClientRect().left,
      ),
    );
    for (const x of xs) expect(x).toBeCloseTo(xs[0]!, 0);
    assertNoErrors(tracker);
  });
}

test("Tab・Shift+Tab を押し続けても、フォーカスはモーダルの中を回り、モーダルは開いたまま", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);
  await page.goto("/library/all");
  await page.getByRole("button", { name: "条件", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "絞り込み" });
  await expect(dialog).toBeVisible();

  for (const key of ["Tab", "Shift+Tab"]) {
    for (let step = 0; step < 30; step += 1) {
      await page.keyboard.press(key);
      const inside = await page.evaluate(
        () => document.activeElement?.closest("[role=dialog]") !== null,
      );
      expect(inside).toBe(true);
    }
  }
  await expect(dialog).toBeVisible();
  assertNoErrors(tracker);
});
