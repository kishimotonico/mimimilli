import { expect, type ConsoleMessage, type Page, type Request } from "@playwright/test";

export const FIXED_NOW = "2026-05-29T00:00:00+09:00";

/** smoke共通のアプリ起動処理。日時を固定し、アニメーションを止めて
 *  遷移待ちの揺らぎを減らす。 */
export async function openApp(page: Page, options: { clearStorageOnce?: boolean } = {}) {
  await page.addInitScript(
    ([fixedNow, clearOnce]) => {
      if (!clearOnce || !sessionStorage.getItem("smoke:booted")) {
        localStorage.clear();
        sessionStorage.clear();
        if (clearOnce) sessionStorage.setItem("smoke:booted", "1");
      }
      const fixedTime = new Date(fixedNow as string).getTime();
      const RealDate = Date;
      class FixedDate extends RealDate {
        constructor(...args: [] | [number | string | Date] | [number, number, ...number[]]) {
          if (args.length === 0) {
            super(fixedTime);
          } else {
            super(...(args as [number, number]));
          }
        }
        static now() {
          return fixedTime;
        }
      }
      window.Date = FixedDate as DateConstructor;
    },
    [FIXED_NOW, options.clearStorageOnce === true] as const,
  );

  await page.goto("/", { waitUntil: "domcontentloaded" });
  const bootTimeout = 20_000;
  await expect(page.locator(".mll-sidebar")).toBeVisible({ timeout: bootTimeout });
  await expect(
    page.locator(".mll-results .mle-col.is-results").getByRole("button").first(),
  ).toBeVisible({ timeout: bootTimeout });
  await page.addStyleTag({
    content: `
      *, *::before, *::after {
        animation-duration: 0s !important;
        animation-delay: 0s !important;
        transition-duration: 0s !important;
        transition-delay: 0s !important;
        caret-color: transparent !important;
      }
    `,
  });
  await page.evaluate(() => document.fonts.ready);
}

export interface ErrorTracker {
  consoleErrors: string[];
  failedResponses: string[];
  pageErrors: string[];
  failedRequests: string[];
  /** ok応答の `${method} ${url}`。SSEの正常closeやTanStack Queryの再フェッチ中断は
   *  ネットワークレベルではERR_ABORTEDと区別できないため、失敗判定から除外する目的で使う。 */
  okUrls: Set<string>;
}

/** コンソールエラー・4xx/5xxレスポンス・未捕捉例外・ネットワークリクエスト失敗を記録する。
 *  smokeテストは末尾で assertNoErrors を呼び、実際の不具合（見た目のズレではない）だけを検知する。 */
export function trackErrors(page: Page): ErrorTracker {
  const tracker: ErrorTracker = {
    consoleErrors: [],
    failedResponses: [],
    pageErrors: [],
    failedRequests: [],
    okUrls: new Set<string>(),
  };
  // 新しいドキュメントへのナビゲーション開始は、旧ドキュメントの未完了リクエストを
  // 中断させる。その中断は不具合ではないため、ナビゲーション開始時点の未完了分を
  // まとめて「中断されても正常」として扱う。
  const pendingRequests = new Set<Request>();
  const expectedAborts = new Set<Request>();
  page.on("console", (message: ConsoleMessage) => {
    if (message.type() === "error") tracker.consoleErrors.push(message.text());
  });
  page.on("response", (response) => {
    if (response.ok()) tracker.okUrls.add(`${response.request().method()} ${response.url()}`);
    if (response.status() >= 400) {
      tracker.failedResponses.push(`${response.status()} ${response.url()}`);
    }
  });
  page.on("pageerror", (error) => {
    tracker.pageErrors.push(error.message);
  });
  page.on("request", (request: Request) => {
    if (request.isNavigationRequest()) {
      for (const pending of pendingRequests) expectedAborts.add(pending);
    }
    pendingRequests.add(request);
  });
  page.on("requestfinished", (request: Request) => {
    pendingRequests.delete(request);
  });
  page.on("requestfailed", (request: Request) => {
    pendingRequests.delete(request);
    const errorText = request.failure()?.errorText ?? "";
    if (
      errorText === "net::ERR_ABORTED" &&
      (request.isNavigationRequest() || expectedAborts.has(request))
    ) {
      return;
    }
    tracker.failedRequests.push(`${request.method()} ${request.url()} ${errorText}`);
  });
  return tracker;
}

function isReportableFailedRequest(line: string, okUrls: Set<string>): boolean {
  if (!line.endsWith("net::ERR_ABORTED")) return true;
  const [method, url] = line.split(" ");
  return method === undefined || url === undefined || !okUrls.has(`${method} ${url}`);
}

/** テストが意図して起こした失敗レスポンス。該当する失敗とそのコンソールエラーだけを除く。1回も起きなければ失敗にする */
export interface ExpectedFailure {
  status: number;
  url: RegExp;
  /** 指定すると、その回数ちょうどで起きたことを確かめる。省略時は1回以上 */
  times?: number;
}

/** trackErrors で集めた4種の異常がいずれも空であることを確認する。expected に当たる失敗レスポンスだけは除く */
export function assertNoErrors(tracker: ErrorTracker, expected: ExpectedFailure[] = []) {
  const matches = (line: string, e: ExpectedFailure) => {
    const [status, url] = line.split(" ");
    return e.status === Number(status) && e.url.test(url ?? "");
  };
  const isExpected = (line: string) => expected.some((e) => matches(line, e));
  const failedResponses = tracker.failedResponses.filter((line) => !isExpected(line));
  for (const e of expected) {
    const count = tracker.failedResponses.filter((line) => matches(line, e)).length;
    const label = `期待した失敗の回数: ${e.status} ${e.url}`;
    if (e.times === undefined) expect(count, label).toBeGreaterThan(0);
    else expect(count, label).toBe(e.times);
  }
  const expectedStatuses = tracker.failedResponses
    .filter(isExpected)
    .map((line) => line.split(" ")[0]!);
  const consoleErrors = [...tracker.consoleErrors];
  for (const status of expectedStatuses) {
    const index = consoleErrors.findIndex(
      (text) => text.startsWith("Failed to load resource") && text.includes(`status of ${status} `),
    );
    if (index >= 0) consoleErrors.splice(index, 1);
  }
  expect(consoleErrors).toEqual([]);
  expect(failedResponses).toEqual([]);
  expect(tracker.pageErrors).toEqual([]);
  expect(
    tracker.failedRequests.filter((line) => isReportableFailedRequest(line, tracker.okUrls)),
  ).toEqual([]);
}

/** 主要画面でヨコ方向スクロールが発生していないことを確認する（レイアウト全損ガード）。 */
export async function expectNoHorizontalOverflow(page: Page) {
  const overflowing = await page.evaluate(() => {
    const doc = document.documentElement;
    return doc.scrollWidth > doc.clientWidth + 1;
  });
  expect(overflowing, "横方向スクロールが発生している").toBe(false);
}

/** 集中モードの面 */
export const focusMode = (page: Page) => page.getByRole("region", { name: "集中モード" });

/** 再生バーの ⤢ で集中モードを開く */
export async function openFocusFromBar(page: Page) {
  await page.locator(".mle-bar1").getByRole("button", { name: "集中モード" }).click();
  await expect(focusMode(page)).toBeVisible();
}

/** 表示中のトースト本体（Ark UI の Toast の root） */
export const toastItems = (page: Page) => page.locator("[data-scope='toast'][data-part='root']");

/** 次の POST /api/smart-folders を 409 で失敗させ、「〇〇を追加できませんでした」のエラートーストを出せるようにする。失敗のレスポンスはブラウザのエラーとして記録されるため、使うテストは assertNoErrors を使わない */
export async function failSmartFolderCreate(page: Page) {
  await page.route("**/api/smart-folders", (route) =>
    route.request().method() === "POST"
      ? route.fulfill({
          status: 409,
          contentType: "application/json",
          body: JSON.stringify({
            error: { code: "conflict", message: "すでにあります" },
          }),
        })
      : route.fallback(),
  );
}

/** Files の行（`.mle-row` のボタン）を名前で引く */
export const fileRow = (page: Page, name: string) =>
  page
    .getByRole("button", {
      name: new RegExp(`(?<![\\w.])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`),
    })
    .and(page.locator(".mle-row"));

/** 絞り込みのバーの、検索条件のチップ（先頭の選んだ値のチップは含まない） */
export const conditionChips = (page: Page) =>
  page.locator(".mll-tagband .mll-chip:not(.is-selected-value)");

/** 絞り込みのバーの先頭の、選んだ値のチップ */
export const selectedValueChip = (page: Page) => page.locator(".mll-tagband .is-selected-value");

/** 「＋タグ」で text を打って、先頭の候補を Enter で足す。NOT は text の先頭に - を付ける */
export async function addTagFromBar(page: Page, text: string) {
  await page.getByRole("button", { name: "＋タグ", exact: true }).click();
  await page.getByPlaceholder("タグ名（-付きで NOT）").fill(text);
  await expect(page.getByRole("option").first()).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.getByPlaceholder("タグ名（-付きで NOT）")).toHaveCount(0);
}

/** トップバーの「検索」ボタン（バーの「検索を保存」とは別） */
export const searchButton = (page: Page) => page.locator("button.mle-tool", { hasText: /^検索/ });

/** Ctrl+K のパレットを開く（実際のキー操作）。入力の「検索」を返す */
export async function openPalette(page: Page) {
  // goto のあとでも、トップバーが組み上がって（キーの購読が済んで）からキーを押す
  await expect(searchButton(page)).toBeVisible();
  await page.keyboard.press("Control+k");
  const input = page.getByRole("textbox", { name: "検索", exact: true });
  await expect(input).toBeFocused();
  return input;
}

/** パレットの「一覧を絞る」で text で絞る（保持している一覧のキーワードを置き換える。値一覧からは「すべて」を絞る） */
export async function narrowByPalette(page: Page, text: string) {
  const input = await openPalette(page);
  await input.fill(text);
  await page.getByRole("option", { name: new RegExp(`『${text}』で絞る`) }).click();
  await expect(page.locator(".mll-pal")).toHaveCount(0);
}

/** 条件のモーダルのキーワードの行に text を入れて適用する（値一覧でも、その一覧のまま絞る） */
export async function setKeywordByModal(page: Page, text: string) {
  await page.getByRole("button", { name: "条件", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "絞り込み" });
  const keyword = dialog.getByLabel("キーワード", { exact: true });
  await keyword.fill(text);
  await keyword.press("Enter");
  await dialog.getByRole("button", { name: "適用" }).click();
  await expect(dialog).toHaveCount(0);
}
