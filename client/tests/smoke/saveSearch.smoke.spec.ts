// 検索の保存と、集中モードを挟んだ探索（ADR-0041・構想の2本の流れ）。
import type { Page } from "@playwright/test";
import { EMPTY_QUERY } from "@mimimilli/shared";
import { expect, test } from "./fixtures";
import {
  addTagFromBar,
  assertNoErrors,
  failSmartFolderCreate,
  openApp,
  openFocusFromBar,
  focusMode,
  toastItems,
  narrowByPalette,
  setKeywordByModal,
  trackErrors,
} from "./support";

const rail = (page: Page) => page.locator(".mll-sidebar");
const railRow = (page: Page, name: string | RegExp) =>
  rail(page).getByRole("button", typeof name === "string" ? { name, exact: true } : { name });
const workTitles = (page: Page) =>
  page
    .locator(".mll-results")
    .getByRole("button", { name: /を選択、Enterで再生$/ })
    .allTextContents();
const path = (page: Page) => {
  const url = new URL(page.url());
  return `${url.pathname}${url.search}`;
};

test("CV別で値を選んで検索し、「検索を保存」して開き直すと、同じ作品が同じ並びで見える", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);

  await railRow(page, "CV別").click();
  await page
    .getByRole("group", { name: "CVの一覧" })
    .getByRole("button", { name: /^霧島レイ(?!を)/ })
    .click();
  await expect(page).toHaveURL(/\/library\/by-cv\?group=/);
  await narrowByPalette(page, "ボイス");
  await expect.poll(async () => (await workTitles(page)).length).toBe(3);
  const before = await workTitles(page);

  await page.getByRole("button", { name: "検索を保存", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "検索を保存" });
  await expect(dialog.getByLabel("名前")).toHaveValue("霧島レイ・ボイス");
  // 選んだ値は保存の下書きどおり、タグの含む（cv/霧島レイ）の行に入り、検索語はキーワードの行に入る
  await expect(dialog.locator(".mll-qf__tags .mll-chip")).toContainText("霧島レイ");
  await expect(dialog.getByLabel("キーワード", { exact: true })).toHaveValue("ボイス");
  await dialog.getByRole("button", { name: "保存", exact: true }).click();

  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/\/library\/sf-[0-9a-f-]+$/);
  await expect(railRow(page, /^霧島レイ・ボイス/)).toHaveAttribute("aria-current", "true");
  await expect.poll(() => workTitles(page)).toEqual(before);
  await expect(page.getByRole("button", { name: "検索を保存", exact: true })).toHaveCount(0);

  await railRow(page, "すべて").click();
  await railRow(page, /^霧島レイ・ボイス/).click();
  await expect.poll(() => workTitles(page)).toEqual(before);

  assertNoErrors(tracker);
});

test("CV別の値一覧で検索して「検索を保存」すると、グループ分けを保ったまま保存され、開くと同じ値一覧が見える", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);

  await railRow(page, "CV別").click();
  const valueList = page.getByRole("group", { name: "CVの一覧" });
  await expect(valueList.getByRole("button").first()).toBeVisible();
  const names = async () => valueList.getByRole("button").allTextContents();
  const unfiltered = await names();
  // 値一覧のまま語で絞る（パレットの「一覧を絞る」は値一覧からは「すべて」を絞るので、条件のモーダルのキーワードで入れる）
  await setKeywordByModal(page, "ボイス");
  await expect(page).toHaveURL(/\/library\/by-cv\?kw=/);
  await expect.poll(names).not.toEqual(unfiltered);
  const before = await names();

  await expect(page.getByRole("button", { name: "検索を保存", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "別名で保存", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "検索を保存" });
  await expect(dialog.getByLabel("名前")).toHaveValue("CV別・ボイス");
  await dialog.getByRole("button", { name: "保存", exact: true }).click();

  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/\/library\/sf-[0-9a-f-]+$/);
  await expect(railRow(page, /^CV別・ボイス/)).toHaveAttribute("aria-current", "true");
  await expect.poll(names).toEqual(before);
  await expect(page.getByRole("button", { name: "別名で保存", exact: true })).toHaveCount(0);

  assertNoErrors(tracker);
});

test("自作のスマートフォルダーにチップを足して上書きし、トーストの「元に戻す」で条件とソートが戻る", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);

  const created = await page.request.post("/api/smart-folders", {
    data: {
      name: "ボイス",
      query: { ...EMPTY_QUERY, keyword: [{ text: "ボイス", exclude: false }] },
      sort: null,
      groupBy: null,
      groupSort: null,
    },
  });
  expect(created.status()).toBe(201);
  const { id } = (await created.json()) as { id: string };
  await page.goto(`/library/${id}`);
  await expect.poll(async () => (await workTitles(page)).length).toBeGreaterThan(1);
  const original = await workTitles(page);
  await expect(page.getByRole("button", { name: /を上書き$/ })).toHaveCount(0);

  await addTagFromBar(page, "霧島");
  await expect.poll(async () => (await workTitles(page)).length).toBeLessThan(original.length);

  await page.getByRole("button", { name: "ソート", exact: true }).click();
  await page
    .getByRole("menu")
    .getByRole("menuitemradio", { name: /^タイトル（Z→A）/ })
    .click();
  await page.getByRole("button", { name: "ソート", exact: true }).hover();
  await expect(page.getByRole("tooltip")).toHaveText("ソート: タイトル（Z→A）");
  await expect.poll(async () => (await workTitles(page)).length).toBeGreaterThan(0);
  const sorted = await workTitles(page);
  await page.getByRole("button", { name: "「ボイス」を上書き" }).click();
  await expect(page.getByText("「ボイス」を上書きしました")).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/library/${id}$`));
  await expect.poll(() => workTitles(page)).toEqual(sorted);
  const overwritten = (await (await page.request.get("/api/smart-folders")).json()) as {
    id: string;
    sort: { id: string; fixed: boolean } | null;
  }[];
  // 上書きは、条件とこのページで選んだソートを保存する
  expect(overwritten.find((item) => item.id === id)?.sort).toEqual({
    id: "title-desc",
    fixed: false,
  });

  await page.getByRole("button", { name: "元に戻す" }).click();
  await expect.poll(async () => (await workTitles(page)).toSorted()).toEqual(original.toSorted());
  const restored = await page.request.get("/api/smart-folders");
  const folders = (await restored.json()) as {
    id: string;
    query: unknown;
    sort: { id: string; fixed: boolean } | null;
  }[];
  const folder = folders.find((item) => item.id === id);
  expect(folder?.query).toEqual({
    ...EMPTY_QUERY,
    keyword: [{ text: "ボイス", exclude: false }],
  });
  expect(folder?.sort).toBeNull();

  // 元に戻したあとの定義は既定なしのソートで、選んでいたソート（title-desc）が引き継がれたまま見える
  const desc = await page.request.post("/api/library/works", {
    data: { query: folder?.query, sort: "title-desc", limit: 500 },
  });
  const descTitles = ((await desc.json()) as { items: { title: string }[] }).items.map(
    (item) => item.title,
  );
  await expect
    .poll(async () => {
      const titles = await workTitles(page);
      return (
        titles.length === descTitles.length &&
        titles.every((text, index) => text.includes(descTitles[index]!))
      );
    })
    .toBe(true);

  assertNoErrors(tracker);
});

test("「戻す」で条件とこのページのソートが保存どおりに戻り、戻したあとは保存の操作が消える", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);

  const created = await page.request.post("/api/smart-folders", {
    data: {
      name: "ボイス",
      query: { ...EMPTY_QUERY, keyword: [{ text: "ボイス", exclude: false }] },
      sort: { id: "title-asc", fixed: false },
      groupBy: null,
      groupSort: null,
    },
  });
  const { id } = (await created.json()) as { id: string };
  await page.goto(`/library/${id}`);
  await expect.poll(async () => (await workTitles(page)).length).toBeGreaterThan(1);
  const original = await workTitles(page);

  await addTagFromBar(page, "霧島");
  await expect(page.getByRole("button", { name: "戻す", exact: true })).toBeVisible();
  await expect.poll(async () => (await workTitles(page)).length).toBeLessThan(original.length);
  await page.getByRole("button", { name: "戻す", exact: true }).click();

  await expect.poll(() => workTitles(page)).toEqual(original);
  await expect(page.getByRole("button", { name: "戻す", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /を上書き$/ })).toHaveCount(0);

  assertNoErrors(tracker);
});

const SAVE_SCENARIOS = ["複製", "新規保存（サイドバー開）", "新規保存（サイドバー閉）"];

for (const scenarioName of SAVE_SCENARIOS) {
  test(`検索の保存・複製の保存中にフォーカスが body を経由せず、失敗してもダイアログ内に残る: ${scenarioName}`, async ({
    page,
  }) => {
    const tracker = trackErrors(page);
    await openApp(page);
    await page.evaluate(() => {
      const w = window as unknown as { __watch: boolean; __bodyFrames: number };
      w.__watch = false;
      w.__bodyFrames = 0;
      const sample = () => {
        const open = document.querySelector('[role="dialog"]:not([inert])') !== null;
        if (w.__watch && open && document.activeElement === document.body) w.__bodyFrames += 1;
        requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    });
    const setWatch = (on: boolean) =>
      page.evaluate((value) => {
        (window as unknown as { __watch: boolean }).__watch = value;
      }, on);
    const bodyFrames = () =>
      page.evaluate(() => (window as unknown as { __bodyFrames: number }).__bodyFrames);
    const dialog = page.getByRole("dialog");
    const save = dialog.getByRole("button", { name: "保存", exact: true });
    /** 保存のレスポンスを release まで止める。断言が済んでから返すので、負荷で遅れても落ちない */
    const holdPost = async (status: number) => {
      let release: () => void = () => {};
      const released = new Promise<void>((resolve) => {
        release = resolve;
      });
      await page.route("**/api/smart-folders", async (route) => {
        if (route.request().method() !== "POST") return route.fallback();
        await released;
        return status === 200
          ? route.fallback()
          : route.fulfill({
              status,
              contentType: "application/json",
              body: JSON.stringify({ error: { code: "conflict", message: "すでにあります" } }),
            });
      });
      return release;
    };

    const sidebarToggle = page.getByRole("button", { name: "サイドバー" });
    const openSave = async () => {
      await railRow(page, "すべて").click();
      await narrowByPalette(page, "ボイス");
    };
    const scenarios = [
      {
        name: "複製",
        open: async () => {
          await railRow(page, "ランダム").click();
          await railRow(page, "ランダム").click({ button: "right" });
          await page.getByRole("menu").getByRole("menuitem", { name: "複製…" }).click();
        },
        returned: () => rail(page).locator('[aria-current="true"]'),
      },
      {
        name: "新規保存（サイドバー開）",
        open: async () => {
          await openSave();
          await page.getByRole("button", { name: "検索を保存", exact: true }).click();
        },
        returned: () => rail(page).locator('[aria-current="true"]'),
      },
      {
        name: "新規保存（サイドバー閉）",
        open: async () => {
          await openSave();
          await sidebarToggle.click();
          await expect(rail(page)).toHaveCount(0);
          await page.getByRole("button", { name: "検索を保存", exact: true }).click();
        },
        returned: () => page.locator("[data-results-pane]"),
        cleanup: async () => {
          await sidebarToggle.click();
          await expect(rail(page)).toBeVisible();
        },
      },
    ];
    const scenario = scenarios.find((s) => s.name === scenarioName);
    if (!scenario) throw new Error(`未定義のシナリオ: ${scenarioName}`);
    {
      for (let round = 0; round < 3; round += 1) {
        const releaseFailure = await holdPost(409);
        await scenario.open();
        await expect(dialog.getByLabel("名前")).toBeFocused();
        await setWatch(true);
        await save.click();
        await expect(dialog.getByLabel("名前")).toHaveAttribute("readonly", "");
        await expect(save).toBeFocused();
        releaseFailure();
        await expect(dialog.getByLabel("名前")).not.toHaveAttribute("readonly");
        expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
        await page.unroute("**/api/smart-folders");

        const releaseSuccess = await holdPost(200);
        await dialog
          .getByLabel("名前")
          .fill(`保存${round}-${Math.random().toString(36).slice(2, 6)}`);
        await dialog.getByLabel("名前").press("Enter");
        await expect(dialog.getByLabel("名前")).toHaveAttribute("readonly", "");
        await expect(dialog.getByLabel("名前")).toBeFocused();
        releaseSuccess();
        await expect(dialog).toHaveCount(0);
        await expect(scenario.returned(), scenario.name).toBeFocused();
        await setWatch(false);
        await page.unroute("**/api/smart-folders");
        await scenario.cleanup?.();
      }
    }
    expect(await bodyFrames()).toBe(0);
    assertNoErrors(tracker, [{ status: 409, url: /\/api\/smart-folders$/ }]);
  });
}

test("結果面は、マウスでクリックしたときはフォーカスリングを出さず、フォーカスは受ける", async ({
  page,
}) => {
  await openApp(page);
  const pane = page.locator("[data-results-pane]");
  await pane.click({ position: { x: 1, y: 1 } });
  await expect(pane).toBeFocused();
  expect(await pane.evaluate((el) => el.matches(":focus-visible"))).toBe(false);
});

test("エラーのトーストが出たままでも、上書きの「元に戻す」が並んで出て、押すと条件が戻る", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);

  const created = await page.request.post("/api/smart-folders", {
    data: {
      name: "ボイス",
      query: { ...EMPTY_QUERY, keyword: [{ text: "ボイス", exclude: false }] },
      sort: null,
      groupBy: null,
      groupSort: null,
    },
  });
  const { id } = (await created.json()) as { id: string };
  await page.goto(`/library/${id}`);
  await expect.poll(async () => (await workTitles(page)).length).toBeGreaterThan(1);
  const original = await workTitles(page);

  await failSmartFolderCreate(page);
  await rail(page).getByRole("button", { name: "追加", exact: true }).click();
  await page.getByRole("menu").getByRole("menuitem", { name: "シリーズ別" }).click();
  await expect(toastItems(page).getByText("「シリーズ別」を追加できませんでした")).toBeVisible();
  await page.unroute("**/api/smart-folders");

  await addTagFromBar(page, "霧島");
  await expect.poll(async () => (await workTitles(page)).length).toBeLessThan(original.length);
  await page.getByRole("button", { name: "「ボイス」を上書き" }).click();
  await expect(toastItems(page).getByText("「ボイス」を上書きしました")).toBeVisible();
  await expect(toastItems(page).getByText("「シリーズ別」を追加できませんでした")).toBeVisible();

  await toastItems(page).getByRole("button", { name: "元に戻す" }).click();
  await expect.poll(() => workTitles(page)).toEqual(original);
  expect(tracker.pageErrors).toEqual([]);
});

test("ライブラリ → 集中モード → 出る → 戻る で、元の画面に戻って探索を続けられる", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);
  await page.getByText("ツンデレ後輩ちゃんの秘密のお世話ボイス", { exact: false }).click();
  await page.locator(".mle-prv").getByRole("button", { name: "最初から再生" }).click();
  await expect(page.locator(".mle-bar1")).toBeVisible();

  await railRow(page, "CV別").click();
  await page
    .getByRole("group", { name: "CVの一覧" })
    .getByRole("button", { name: /^霧島レイ(?!を)/ })
    .click();
  const valuePath = path(page);

  await openFocusFromBar(page);
  await page.getByRole("button", { name: "集中モードを出る" }).click();
  await expect(focusMode(page)).toHaveCount(0);
  expect(path(page)).toBe(valuePath);

  await page.goBack();
  await expect(page).toHaveURL(/\/library\/by-cv$/);
  await page
    .getByRole("group", { name: "CVの一覧" })
    .getByRole("button", { name: /^天音かなで/ })
    .click();
  await expect(page).toHaveURL(/\/library\/by-cv\?group=/);
  expect(new URL(page.url()).searchParams.get("group")).toBe("天音かなで");
  await expect(
    page
      .locator(".mll-results")
      .getByRole("button", { name: /を選択、Enterで再生$/ })
      .first(),
  ).toBeVisible();

  assertNoErrors(tracker);
});

test("サイドバーを閉じたままでも「検索を保存」でダイアログが出て、開いたときに古いダイアログは出ない", async ({
  page,
}) => {
  const tracker = trackErrors(page);
  await openApp(page);
  await narrowByPalette(page, "ボイス");
  await expect.poll(async () => (await workTitles(page)).length).toBeGreaterThan(0);

  await page.getByRole("button", { name: "サイドバー" }).click();
  await expect(rail(page)).toHaveCount(0);
  await page.getByRole("button", { name: "検索を保存", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "検索を保存" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "キャンセル" }).click();
  await expect(dialog).toHaveCount(0);

  await page.getByRole("button", { name: "サイドバー" }).click();
  await expect(rail(page)).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  assertNoErrors(tracker);
});
