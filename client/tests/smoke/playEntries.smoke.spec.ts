import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { assertNoErrors, fileRow, openApp, trackErrors } from "./support";

const WORK_ID = "RJ501001";
const WORK_TITLE = "夜更けの図書室で囁き朗読";

interface FixtureWork {
  defaultVariantId: string;
  variants: Array<{ id: string; tracks: Array<{ id: string; title: string }> }>;
}

async function fixtureTracks(page: Page) {
  const work = (await (await page.request.get(`/api/works/${WORK_ID}`)).json()) as FixtureWork;
  const variant = work.variants.find((candidate) => candidate.id === work.defaultVariantId)!;
  return { variantId: variant.id, tracks: variant.tracks };
}

const barTrack = (page: Page) => page.locator(".mle-bar1__track");

test("作品ページのトラック行で選んだトラックから鳴り、同じ作品の別の行ではそこへ移る", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);
  const { tracks } = await fixtureTracks(page);
  await page.getByText(WORK_TITLE, { exact: false }).click();
  const panel = page.locator(".mle-prv");

  await panel.getByRole("button", { name: `${tracks[2]!.title}を再生` }).click();
  await expect(barTrack(page)).toHaveText(tracks[2]!.title);

  await panel.getByRole("button", { name: `${tracks[4]!.title}を再生` }).click();
  await expect(barTrack(page)).toHaveText(tracks[4]!.title);

  await page.locator(".mle-bar1").getByRole("button", { name: "次のトラック" }).click();
  await expect(barTrack(page)).toHaveText(tracks[5]!.title);
  await expect(
    page.locator(".mle-bar1").getByRole("button", { name: "次のトラック" }),
  ).toBeDisabled();

  assertNoErrors(tracker);
});

test("作品ページの「続きから再生」は保存したトラックと位置から鳴る", async ({ page }) => {
  const tracker = trackErrors(page);
  await openApp(page);
  const { variantId, tracks } = await fixtureTracks(page);
  const saved = await page.request.post(`/api/works/${WORK_ID}/resume`, {
    data: { variantId, trackId: tracks[2]!.id, offsetSec: 201 },
  });
  expect(saved.ok()).toBe(true);

  await page.getByText(WORK_TITLE, { exact: false }).click();
  await page.locator(".mle-prv").getByRole("button", { name: "続きから再生" }).click();

  await expect(barTrack(page)).toHaveText(tracks[2]!.title);
  const seek = page.getByRole("slider", { name: "再生位置" });
  await expect
    .poll(async () => Number(await seek.getAttribute("aria-valuenow")))
    .toBeGreaterThanOrEqual(201);

  assertNoErrors(tracker);
});

test("Files の「このファイルを再生」でファイルが鳴る", async ({ page }) => {
  const tracker = trackErrors(page);
  await openApp(page);

  await page.getByRole("button", { name: "ファイル", exact: true }).click();
  await fileRow(page, "fanza").dblclick();
  await fileRow(page, "d00001.mp3").click();
  await page
    .locator(".mle-prv.is-files")
    .getByRole("button", { name: "このファイルを再生" })
    .click();

  await expect(barTrack(page)).toHaveText("d00001.mp3");
  await expect(page.locator(".mle-bar1__work")).toHaveText("ファイル");

  assertNoErrors(tracker);
});
