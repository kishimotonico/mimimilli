// 解析結果つきの解決（取得時に保存した解析結果の再利用）と、候補のDLsite状態の導出。
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import type { DlsiteWorkInfo } from "@mimimilli/shared";
import {
  DLSITE_PARSER,
  DLSITE_PARSER_VERSION,
  normalizeDlsiteCoverUrl,
  parseDlsiteHtml,
} from "../../src/adapters/real/dlsite.ts";
import { DlsiteCache } from "../../src/adapters/real/dlsiteCache.ts";
import { DEFAULT_DLSITE_REQUEST_CONFIG } from "../../src/adapters/real/dlsiteConfig.ts";
import { createDlsiteFetch } from "../../src/adapters/real/dlsiteFetch.ts";
import { DlsiteScheduler } from "../../src/adapters/real/dlsiteScheduler.ts";
import {
  createDlsiteProductResolver,
  dlsiteFetchStateOfProductResolution,
} from "../../src/adapters/real/dlsiteProductResolve.ts";
import {
  createCandidateDlsiteSource,
  deriveDlsiteProductSummary,
} from "../../src/adapters/real/scanCandidateDlsite.ts";
import { jpegResponse, sampleWorkHtml } from "../helpers/dlsiteTransport.ts";
import { SAMPLE_COVER_JPEG_BASE64 } from "../helpers/sampleLibrary.ts";
import { makeTestDirectory } from "../helpers/testDirectory.ts";

const CODE = "RJ000001";
const HTML_CONTENT_TYPE = "text/html; charset=utf-8";
const TTL = { ok: 100, parse_error: 20, not_found: 30, error: 40 } as const;

const SAMPLE_INFO = (() => {
  const parsed = parseDlsiteHtml(sampleWorkHtml(CODE), CODE);
  assert.ok(parsed.ok);
  return parsed.info;
})();

function setup(t: { after: (callback: () => void) => void }) {
  const directory = makeTestDirectory("dlsite-product-resolve");
  t.after(directory.cleanup);
  const path = join(directory.path, "cache.sqlite");
  let clock = 1_000;
  const open = () => directory.own(new DlsiteCache({ path, clock: () => clock, ttlsMs: TTL }));
  const countingParse = () => {
    const state = { calls: 0 };
    const parse: typeof parseDlsiteHtml = (html, rjCode) => {
      state.calls += 1;
      return parseDlsiteHtml(html, rjCode);
    };
    return { state, parse };
  };
  return { open, setClock: (value: number) => (clock = value), countingParse };
}

function record(
  cache: DlsiteCache,
  options: { code?: string; html?: string; withParsed?: boolean; title?: string } = {},
): DlsiteWorkInfo {
  const code = options.code ?? CODE;
  const html = options.html ?? sampleWorkHtml(code, { title: options.title, cover: false });
  const parsed = parseDlsiteHtml(html, code);
  assert.ok(parsed.ok);
  cache.recordSuccess({
    productCode: code,
    contentType: HTML_CONTENT_TYPE,
    html,
    parse: {
      parserVersion:
        options.withParsed === false ? DLSITE_PARSER_VERSION - 1 : DLSITE_PARSER_VERSION,
      info: parsed.info,
    },
  });
  return parsed.info;
}

test("取得時に解析結果を保存すると、候補の導出は何度でも・再起動後でも解析しない", (t) => {
  const { open, countingParse } = setup(t);
  const first = open();
  const info = record(first);
  const { state, parse } = countingParse();

  const source = createCandidateDlsiteSource(
    first,
    createDlsiteProductResolver(first, { version: DLSITE_PARSER_VERSION, parse }),
  );
  const expected = { state: "fetched", title: info.title, cover: { state: "none" } };
  assert.deepEqual(deriveDlsiteProductSummary(source, CODE), expected);
  assert.deepEqual(deriveDlsiteProductSummary(source, CODE), expected);
  assert.equal(state.calls, 0);

  first.close();
  const restarted = open();
  const restartedSource = createCandidateDlsiteSource(
    restarted,
    createDlsiteProductResolver(restarted, { version: DLSITE_PARSER_VERSION, parse }),
  );
  assert.deepEqual(deriveDlsiteProductSummary(restartedSource, CODE), expected);
  assert.equal(state.calls, 0);
});

test("解析結果が無いsnapshotは1回だけ解析して書き戻し、以後は解析しない", (t) => {
  const { open, countingParse } = setup(t);
  const cache = open();
  const info = record(cache, { withParsed: false });
  const { state, parse } = countingParse();
  const resolve = createDlsiteProductResolver(cache, { version: DLSITE_PARSER_VERSION, parse });

  for (let i = 0; i < 3; i++) {
    const resolution = resolve(CODE);
    assert.equal(resolution.kind, "html");
    if (resolution.kind === "html") assert.deepEqual(resolution.result, { ok: true, info });
  }
  assert.equal(state.calls, 1);
});

test("パーサーの版が違う解析結果は解析し直される", (t) => {
  const { open, countingParse } = setup(t);
  const cache = open();
  const info = record(cache);
  const head = cache.resolveHead({ productCode: CODE });
  assert.equal(head.kind, "html");
  cache.writeParsed({ productCode: CODE }, head.kind === "html" ? head.fetchedAt : 0, {
    parserVersion: DLSITE_PARSER_VERSION - 1,
    info: { ...info, title: "古い解析結果" },
  });
  const { state, parse } = countingParse();
  const resolve = createDlsiteProductResolver(cache, { version: DLSITE_PARSER_VERSION, parse });

  const resolution = resolve(CODE);
  assert.equal(
    resolution.kind === "html" && resolution.result.ok && resolution.result.info.title,
    info.title,
  );
  assert.equal(state.calls, 1);
  resolve(CODE);
  assert.equal(state.calls, 1);
});

test("snapshotが取り直されると、古い解析結果は使われず新しい内容を返す", (t) => {
  const { open, setClock } = setup(t);
  const cache = open();
  const source = createCandidateDlsiteSource(
    cache,
    createDlsiteProductResolver(cache, DLSITE_PARSER),
  );
  record(cache, { title: "前のタイトル" });
  assert.equal(deriveDlsiteProductSummary(source, CODE).state, "fetched");
  setClock(1_010);
  record(cache, { title: "取り直したタイトル" });
  assert.deepEqual(deriveDlsiteProductSummary(source, CODE), {
    state: "fetched",
    title: "取り直したタイトル",
    cover: { state: "none" },
  });
});

test("状態の導出: ok=取得済み、parse_error=失敗、失敗の記録、TTL切れ=未取得", (t) => {
  const { open, setClock } = setup(t);
  const cache = open();
  const source = createCandidateDlsiteSource(
    cache,
    createDlsiteProductResolver(cache, DLSITE_PARSER),
  );
  const stateOf = (code: string) => deriveDlsiteProductSummary(source, code).state;

  assert.equal(stateOf("RJ000009"), "none");
  record(cache);
  assert.equal(stateOf(CODE), "fetched");

  cache.recordSuccess({
    productCode: "RJ000002",
    parse: { parserVersion: DLSITE_PARSER_VERSION, info: null },
    contentType: HTML_CONTENT_TYPE,
    html: "<html></html>",
  });
  assert.equal(stateOf("RJ000002"), "failed");

  cache.recordFailure({ productCode: "RJ000003", outcome: "not_found" });
  cache.recordFailure({ productCode: "RJ000004", outcome: "error" });
  assert.equal(stateOf("RJ000003"), "not_found");
  assert.equal(stateOf("RJ000004"), "failed");

  // 有効な失敗の記録がsnapshotより優先され、記録が切れるとsnapshotが見える
  cache.recordFailure({ productCode: CODE, outcome: "error" });
  assert.equal(stateOf(CODE), "failed");
  setClock(1_041);
  assert.equal(stateOf(CODE), "fetched");

  setClock(1_101);
  assert.equal(stateOf(CODE), "none");
  assert.equal(stateOf("RJ000002"), "none");
});

test("outcomeがokでも解析できなくなったsnapshotは失敗になる", (t) => {
  const { open } = setup(t);
  const cache = open();
  cache.recordSuccess({
    productCode: CODE,
    parse: { parserVersion: DLSITE_PARSER_VERSION - 1, info: SAMPLE_INFO },
    contentType: HTML_CONTENT_TYPE,
    html: "<html><body>タイトルなし</body></html>",
  });
  const resolution = createDlsiteProductResolver(cache, DLSITE_PARSER)(CODE);
  assert.equal(dlsiteFetchStateOfProductResolution(resolution), "failed");
  assert.equal(
    deriveDlsiteProductSummary(
      createCandidateDlsiteSource(cache, createDlsiteProductResolver(cache, DLSITE_PARSER)),
      CODE,
    ).state,
    "failed",
  );
});

test("カバーの状態: 画像が無ければnone、未取得ならmissing、入れればcached、失敗の記録はTTLのあいだfailed", (t) => {
  const { open, setClock } = setup(t);
  const cache = open();
  const source = createCandidateDlsiteSource(
    cache,
    createDlsiteProductResolver(cache, DLSITE_PARSER),
  );

  const coverless = record(cache);
  assert.deepEqual(deriveDlsiteProductSummary(source, CODE), {
    state: "fetched",
    title: coverless.title,
    cover: { state: "none" },
  });

  const info = record(cache, { html: sampleWorkHtml(CODE) });
  const coverUrl = normalizeDlsiteCoverUrl(info.coverUrl!);
  const coverOf = () => {
    const summary = deriveDlsiteProductSummary(source, CODE);
    assert.equal(summary.state, "fetched");
    return summary.state === "fetched" ? summary.cover : null;
  };
  assert.deepEqual(coverOf(), { state: "missing" });

  cache.recordCoverFailure(coverUrl);
  assert.deepEqual(coverOf(), { state: "failed" });
  setClock(1_041);
  assert.deepEqual(coverOf(), { state: "missing" });

  cache.recordCoverFailure(coverUrl);
  setClock(1_050);
  cache.putCover(coverUrl, new Uint8Array([0xff, 0xd8, 0xff]), "image/jpeg");
  assert.deepEqual(coverOf(), {
    state: "cached",
    key: DlsiteCache.coverKey(coverUrl),
    version: 1_050,
  });
});

test("RJコードが無い候補は未取得", (t) => {
  const { open } = setup(t);
  const cache = open();
  const source = createCandidateDlsiteSource(
    cache,
    createDlsiteProductResolver(cache, DLSITE_PARSER),
  );
  assert.deepEqual(deriveDlsiteProductSummary(source, null), { state: "none" });
});

test("resolveHead は resolve と同じ判断を、本文を読まずに返す", (t) => {
  const { open, setClock } = setup(t);
  const cache = open();
  const key = { productCode: CODE };
  const withoutHtml = (resolution: ReturnType<DlsiteCache["resolve"]>) => {
    if (resolution.kind !== "html") return resolution;
    const { html: _html, ...head } = resolution;
    return head;
  };
  const assertSame = () =>
    assert.deepEqual(cache.resolveHead(key), withoutHtml(cache.resolve(key)));

  assertSame();
  record(cache);
  assertSame();
  cache.recordFailure({ productCode: CODE, outcome: "not_found" });
  assertSame();
  setClock(1_031);
  assertSame();
  setClock(1_101);
  assertSame();
});

test("cleanupExpired は対応するsnapshotが無い解析結果の行も消す", (t) => {
  const { open, setClock } = setup(t);
  const cache = open();
  record(cache);
  assert.ok(cache.readParsed({ productCode: CODE }));
  setClock(1_101);
  assert.equal(cache.cleanupExpired(), 2);
  assert.equal(cache.readParsed({ productCode: CODE }), null);
});

test("parse_errorで取り直すと、前の解析結果は失敗の記録に置き換わる", (t) => {
  const { open, setClock } = setup(t);
  const cache = open();
  record(cache);
  setClock(1_005);
  cache.recordSuccess({
    productCode: CODE,
    parse: { parserVersion: DLSITE_PARSER_VERSION, info: null },
    contentType: HTML_CONTENT_TYPE,
    html: "<html></html>",
  });
  assert.equal(cache.readParsed({ productCode: CODE })?.info, null);
});

test("カバーの状態: 許可外ホストのcoverUrlはfailedになる", (t) => {
  const { open } = setup(t);
  const cache = open();
  const source = createCandidateDlsiteSource(
    cache,
    createDlsiteProductResolver(cache, DLSITE_PARSER),
  );
  record(cache, { html: sampleWorkHtml(CODE).replace("//img.dlsite.jp/", "//evil.example/") });
  const summary = deriveDlsiteProductSummary(source, CODE);
  assert.ok(summary.state === "fetched");
  assert.deepEqual(summary.cover, { state: "failed" });
});

function prefetchSetup(
  t: Parameters<typeof setup>[0],
  options: { offline?: boolean; transport?: (init: RequestInit) => Promise<Response> } = {},
) {
  const { open } = setup(t);
  const cache = open();
  const config = {
    ...DEFAULT_DLSITE_REQUEST_CONFIG,
    offline: options.offline ?? false,
    requestIntervalMs: 0,
    retryCount: 0,
    maxBackoffMs: 0,
    timeoutMs: 1_000,
  };
  const scheduler = new DlsiteScheduler(config, {
    transport: (_input, init) =>
      options.transport?.(init ?? {}) ?? Promise.reject(new Error("unexpected request")),
  });
  const fetch = createDlsiteFetch({
    dlsiteCache: cache,
    dlsiteCacheOptions: { path: "unused" },
    dlsiteRequestConfig: config,
    dlsiteScheduler: scheduler,
    parser: DLSITE_PARSER,
  });
  const info = record(cache, { html: sampleWorkHtml(CODE) });
  return { cache, fetch, coverUrl: info.coverUrl!, key: normalizeDlsiteCoverUrl(info.coverUrl!) };
}

const waitsForAbort = (init: RequestInit) =>
  new Promise<Response>((_resolve, reject) => {
    init.signal?.addEventListener("abort", () => reject(new DOMException("t", "AbortError")), {
      once: true,
    });
  });

test("prefetchCover: スケジューラ自身の時間切れ（AbortError）は取得失敗として記録する", async (t) => {
  const { cache, fetch, coverUrl, key } = prefetchSetup(t, {
    transport: () => Promise.reject(new DOMException("timeout", "AbortError")),
  });
  await fetch.prefetchCover(coverUrl);
  assert.equal(cache.hasCoverFailure(key), true);
});

test("prefetchCover: オフライン設定では失敗を記録しない", async (t) => {
  const { cache, fetch, coverUrl, key } = prefetchSetup(t, { offline: true });
  await fetch.prefetchCover(coverUrl);
  assert.equal(cache.hasCoverFailure(key), false);
});

test("prefetchCover: 呼び出し元の中止は再送出し、失敗を記録しない", async (t) => {
  const { cache, fetch, coverUrl, key } = prefetchSetup(t, { transport: waitsForAbort });
  const controller = new AbortController();
  const pending = fetch.prefetchCover(coverUrl, { signal: controller.signal });
  controller.abort();
  await assert.rejects(pending, { name: "AbortError" });
  assert.equal(cache.hasCoverFailure(key), false);
});

const SAMPLE_COVER = new Uint8Array(Buffer.from(SAMPLE_COVER_JPEG_BASE64, "base64"));
const BROKEN_COVER = new Uint8Array([0xff, 0xd8, 0xff, 0x00, 0x01, 0x02]);

test("prefetchCover: 画像として読めない本体は保存せず、取得失敗として記録する", async (t) => {
  const { cache, fetch, coverUrl, key } = prefetchSetup(t, {
    transport: () => Promise.resolve(jpegResponse(BROKEN_COVER)),
  });
  await fetch.prefetchCover(coverUrl);
  assert.equal(cache.getCover(key), null);
  assert.equal(cache.hasCoverFailure(key), true);
});

test("prefetchCover: forceでも読めるキャッシュは通信せず使い、読めないキャッシュだけ取り直して置き換える", async (t) => {
  let requests = 0;
  const { cache, fetch, coverUrl, key } = prefetchSetup(t, {
    transport: () => {
      requests += 1;
      return Promise.resolve(jpegResponse(SAMPLE_COVER));
    },
  });
  cache.putCover(key, SAMPLE_COVER, "image/jpeg");
  await fetch.prefetchCover(coverUrl, { force: true });
  assert.equal(requests, 0);

  cache.putCover(key, BROKEN_COVER, "image/jpeg");
  await fetch.prefetchCover(coverUrl);
  assert.equal(requests, 0);
  assert.deepEqual(cache.getCover(key)?.body, BROKEN_COVER);

  await fetch.prefetchCover(coverUrl, { force: true });
  assert.equal(requests, 1);
  assert.deepEqual(cache.getCover(key)?.body, SAMPLE_COVER);
});

test("読み直して結果が変わると、snapshotのoutcomeと有効期限も更新される", (t) => {
  const { open, setClock } = setup(t);
  const cache = open();
  const html = sampleWorkHtml(CODE, { cover: false });
  cache.recordSuccess({
    productCode: CODE,
    contentType: HTML_CONTENT_TYPE,
    html,
    parse: { parserVersion: DLSITE_PARSER_VERSION - 1, info: null },
  });
  const fetchedAt = 1_000;
  assert.deepEqual(cache.resolveHead({ productCode: CODE }), {
    kind: "html",
    outcome: "parse_error",
    fetchedAt,
    expiresAt: fetchedAt + TTL.parse_error,
  });

  const resolve = createDlsiteProductResolver(cache, DLSITE_PARSER);
  const resolution = resolve(CODE);
  assert.ok(resolution.kind === "html" && resolution.result.ok);
  assert.equal(resolution.outcome, "ok");
  assert.equal(resolution.expiresAt, fetchedAt + TTL.ok);

  setClock(fetchedAt + TTL.parse_error + 1);
  assert.equal(dlsiteFetchStateOfProductResolution(resolve(CODE)), "fetched");
  assert.equal(cache.cleanupExpired(), 0);
});

test("okだったsnapshotが新しい版で解析失敗になっても期限は縮まず、次の版で読めれば通信なしでokに戻る", (t) => {
  const { open, setClock } = setup(t);
  const cache = open();
  cache.recordSuccess({
    productCode: CODE,
    contentType: HTML_CONTENT_TYPE,
    html: sampleWorkHtml(CODE, { cover: false }),
    parse: { parserVersion: DLSITE_PARSER_VERSION - 1, info: SAMPLE_INFO },
  });
  setClock(1_000 + TTL.parse_error + 10);

  const regressed = createDlsiteProductResolver(cache, {
    version: DLSITE_PARSER_VERSION,
    parse: (_html, code) => ({ ok: false, kind: "parse_error", message: `退行（${code}）` }),
  })(CODE);
  assert.ok(regressed.kind === "html" && !regressed.result.ok);
  assert.equal(regressed.outcome, "parse_error");
  assert.equal(regressed.expiresAt, 1_000 + TTL.ok);

  const fixed = createDlsiteProductResolver(cache, {
    version: DLSITE_PARSER_VERSION + 1,
    parse: parseDlsiteHtml,
  })(CODE);
  assert.ok(fixed.kind === "html" && fixed.result.ok);
  assert.equal(fixed.outcome, "ok");
  assert.equal(fixed.expiresAt, 1_000 + TTL.ok);
});

test("parse_errorのsnapshotは、記録したパーサー版が違えば通信せず読み直し、読めれば成功になる", (t) => {
  const { open, countingParse } = setup(t);
  const cache = open();
  const html = sampleWorkHtml(CODE, { cover: false });
  const info = parseDlsiteHtml(html, CODE);
  assert.ok(info.ok);
  cache.recordSuccess({
    productCode: CODE,
    contentType: HTML_CONTENT_TYPE,
    html,
    parse: { parserVersion: DLSITE_PARSER_VERSION - 1, info: null },
  });
  const { state, parse } = countingParse();
  const resolve = createDlsiteProductResolver(cache, { version: DLSITE_PARSER_VERSION, parse });

  const resolution = resolve(CODE);
  assert.ok(resolution.kind === "html" && resolution.result.ok);
  assert.equal(dlsiteFetchStateOfProductResolution(resolution), "fetched");
  resolve(CODE);
  assert.equal(state.calls, 1);
});

test("parse_errorのsnapshotは、同じパーサー版では読み直さず失敗を返す", (t) => {
  const { open, countingParse } = setup(t);
  const cache = open();
  const html = "<html>解析できない</html>";
  cache.recordSuccess({
    productCode: CODE,
    contentType: HTML_CONTENT_TYPE,
    html,
    parse: { parserVersion: DLSITE_PARSER_VERSION, info: null },
  });
  const { state, parse } = countingParse();
  const resolve = createDlsiteProductResolver(cache, { version: DLSITE_PARSER_VERSION, parse });

  for (let i = 0; i < 2; i++) {
    const resolution = resolve(CODE);
    assert.ok(resolution.kind === "html" && !resolution.result.ok);
    assert.equal(dlsiteFetchStateOfProductResolution(resolution), "failed");
  }
  assert.equal(state.calls, 0);
});
