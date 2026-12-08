// 強制取得は、失敗の記録に加えて、解析に失敗した取得済みの情報も取り直す。fixture と real で同じ。
import assert from "node:assert/strict";
import { test } from "node:test";
import { createFixtureAdapter } from "../src/adapters/fixture/index.ts";
import { DEFAULT_DLSITE_REQUEST_CONFIG } from "../src/adapters/real/dlsiteConfig.ts";
import { createTestRealAdapter } from "./helpers/realAdapter.ts";
import { createApp } from "./helpers/testApp.ts";
import { htmlResponse, mockDlsiteTransport, sampleWorkHtml } from "./helpers/dlsiteTransport.ts";
import { makeTestDirectory } from "./helpers/testDirectory.ts";

const CODE = "RJ000777";

async function fetchByCode(app: ReturnType<typeof createApp>, force: boolean) {
  const res = await app.request(`/api/dlsite/fetch-by-code?force=${force}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ rjCode: CODE }),
  });
  return { status: res.status, body: await res.json() };
}

async function assertForceRefetchesParseError(app: ReturnType<typeof createApp>) {
  const cached = await fetchByCode(app, false);
  assert.equal(cached.status, 502);
  assert.equal(cached.body.error.code, "parse_error");

  const forced = await fetchByCode(app, true);
  assert.equal(forced.status, 200);
  assert.ok(forced.body.info.title);

  const afterward = await fetchByCode(app, false);
  assert.equal(afterward.status, 200);
}

test("fixture: 強制取得は解析に失敗した取得済みの情報を取り直す", async () => {
  const now = Date.now();
  const adapter = createFixtureAdapter({
    works: [],
    dlsiteFetched: [
      { rjCode: CODE, fetched: { info: null, fetchedAt: now, expiresAt: now + 3_600_000 } },
    ],
  });
  const app = createApp(adapter, { timeZone: "UTC" });
  try {
    await assertForceRefetchesParseError(app);
  } finally {
    await app.shutdown();
  }
});

test("real: 強制取得は解析に失敗した取得済みの情報を取り直す", async () => {
  const directory = makeTestDirectory("dlsite-force-refetch");
  let broken = true;
  const adapter = directory.own(
    createTestRealAdapter({
      database: { kind: "memory" },
      dlsiteRequestConfig: {
        ...DEFAULT_DLSITE_REQUEST_CONFIG,
        requestIntervalMs: 0,
        retryCount: 0,
        maxBackoffMs: 0,
        timeoutMs: 1_000,
      },
      dlsiteSchedulerDependencies: mockDlsiteTransport({
        html: (code) => htmlResponse(broken ? "<html></html>" : sampleWorkHtml(code)),
      }),
    }),
  );
  const app = createApp(adapter, { timeZone: "UTC" });
  try {
    // 解析できない本文を取得して、parse_error の snapshot を作る
    const first = await fetchByCode(app, false);
    assert.equal(first.status, 502);
    broken = false;
    const cached = await fetchByCode(app, false);
    assert.equal(cached.status, 502);

    const forced = await fetchByCode(app, true);
    assert.equal(forced.status, 200);
    assert.equal((await fetchByCode(app, false)).status, 200);
  } finally {
    await app.shutdown();
  }
});
