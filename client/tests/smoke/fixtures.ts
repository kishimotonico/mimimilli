// smoke用のworker単位サーバー起動とテスト間状態リセット。
// fixtureアダプタはBunサーバー1インスタンスにつき可変状態を1つ持つため、workerごとに
// 独立したBunサーバー（fixtureアダプタ＋smokeビルドの静的配信）を立て、各テスト開始前に
// サーバー側の状態をリセットして分離する。ビルドはglobalSetupが作る（smokeBuild.ts）。
import { test as base } from "@playwright/test";
import { appendNetworkChangeNotice, watchNetworkChange } from "./networkChange.ts";
import { shutdown, spawnSupervised, waitForLog } from "./processSupport.ts";
import { smokeStaticDir } from "./smokeBuild.ts";

// fixture状態リセットのHTTP待ちがADR-0020のWSL blackhole（未使用ポートへの接続が
// 約2分ハングする既知障害）を踏まないよう、明示的に短いタイムアウトで打ち切る。
const RESET_FETCH_TIMEOUT_MS = 5_000;

// 起動ログ待ちが診断付きで先に落ちるよう、fixture 全体の timeout はそれより長く取る。
const BUN_LOG_TIMEOUT_MS = 60_000;
const FIXTURE_SETUP_MARGIN_MS = 30_000;
const WORKER_SERVERS_TIMEOUT_MS = BUN_LOG_TIMEOUT_MS + FIXTURE_SETUP_MARGIN_MS;

export const test = base.extend<
  { resetFixtureState: void; networkChangeNotice: void },
  { serverURL: string; fixtureScenario: string; dlsiteFetchDelayMs: number }
>({
  // spec側で test.use({ fixtureScenario }) するとworkerのサーバーがそのシナリオで起動する
  fixtureScenario: ["new-work", { scope: "worker", option: true }],
  // 取得中の表示を観測したいspecだけ test.use({ dlsiteFetchDelayMs }) で遅延を足す
  dlsiteFetchDelayMs: [0, { scope: "worker", option: true }],

  // fixtureアダプタのAPIと静的配信を同じBunサーバーが担うので、ページの起点もAPIの起点もこのURL
  serverURL: [
    async ({ fixtureScenario, dlsiteFetchDelayMs }, use) => {
      const bunProc = spawnSupervised("bun", ["src/index.ts"], {
        cwd: "../server",
        env: {
          ...process.env,
          MIMIMILLI_ADAPTER: "fixture",
          MIMIMILLI_MOCK_SCENARIO: fixtureScenario,
          MIMIMILLI_MOCK_DLSITE_FETCH_DELAY_MS: String(dlsiteFetchDelayMs),
          MIMIMILLI_STATIC_DIR: smokeStaticDir(),
          PORT: "0",
        },
      });
      try {
        const [, port] = await waitForLog(
          bunProc,
          /サーバーを起動しました: http:\/\/localhost:(\d+)\s/,
          BUN_LOG_TIMEOUT_MS,
        );
        await use(`http://127.0.0.1:${port}`);
      } finally {
        await shutdown(bunProc, 5_000);
      }
    },
    // 既定ではテストのタイムアウト（30s）が起動にも掛かるので、起動ログ待ちの上限より長く取る。
    { scope: "worker", timeout: WORKER_SERVERS_TIMEOUT_MS },
  ],

  baseURL: async ({ serverURL }, use) => {
    await use(serverURL);
  },

  networkChangeNotice: [
    async ({ page }, use, testInfo) => {
      const sawNetworkChange = watchNetworkChange(page.context());
      await use();
      if (testInfo.status !== testInfo.expectedStatus && sawNetworkChange()) {
        appendNetworkChangeNotice(testInfo.errors);
      }
    },
    { auto: true },
  ],

  resetFixtureState: [
    async ({ serverURL }, use) => {
      const res = await fetch(`${serverURL}/api/__test__/reset`, {
        method: "POST",
        signal: AbortSignal.timeout(RESET_FETCH_TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`fixture状態のリセットに失敗しました: ${res.status}`);
      await use();
    },
    { auto: true },
  ],
});

export { expect } from "@playwright/test";
