import {
  REGISTER_ALL,
  listCandidates,
  registerCandidates,
  runScan,
} from "../helpers/scanLibrary.ts";
// DLsite スクレイパーのテスト。ネットワークアクセスはしない:
// パースは合成 HTML、apply はモック info（coverUrl: null でカバー DL をスキップ）。
import assert from "node:assert/strict";
import { chmodSync, cpSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { test } from "node:test";
import { Database } from "bun:sqlite";
import {
  detectRjCode,
  dlsiteStateUpdateBodySchema,
  dlsiteInfoTags,
  isDlsiteFetchFailed,
  isDlsiteParseFailed,
  normalizeDlsiteAgeRating,
  type DlsiteWorkInfo,
  mergeAppliedDlsiteTags,
} from "@mimimilli/shared";
import {
  fetchDlsiteCover,
  fetchDlsiteHtml,
  dlsiteWorkUrl,
  listDlsiteMissingFields,
  normalizeDlsiteCoverUrl,
  parseDlsiteHtml,
} from "../../src/adapters/real/dlsite.ts";
import {
  DEFAULT_DLSITE_REQUEST_CONFIG,
  DEFAULT_DLSITE_USER_AGENT,
} from "../../src/adapters/real/dlsiteConfig.ts";
import { DlsiteOfflineError } from "../../src/errors.ts";
import { createRealAdapter } from "../../src/adapters/real/index.ts";
import {
  htmlResponse,
  jpegResponse,
  mockDlsiteTransport,
  sampleWorkHtml,
} from "../helpers/dlsiteTransport.ts";
import { createTestRealAdapter } from "../helpers/realAdapter.ts";
import { nts } from "../helpers/tag.ts";
import { makeSampleLibrary } from "../helpers/sampleLibrary.ts";
import { makeTestDirectory } from "../helpers/testDirectory.ts";
import { configureRoot } from "../helpers/rootFolder.ts";
import { fetchDlsiteOfWorks } from "../helpers/dlsiteFetch.ts";
import { applyFetchedDlsite, fetchDlsiteForWork } from "../helpers/dlsiteApply.ts";

const FAST_DLSITE_REQUEST_CONFIG = {
  ...DEFAULT_DLSITE_REQUEST_CONFIG,
  requestIntervalMs: 0,
  retryCount: 0,
  maxBackoffMs: 0,
  timeoutMs: 1_000,
};

const SAMPLE_HTML = `
<html><body>
  <h1 id="work_name">  耳元ささやきの夜  </h1>
  <span class="maker_name"><a href="#">夜想曲</a></span>
  <table>
    <tr><th>販売日</th><td>2026年01月01日</td></tr>
    <tr><th>声優</th><td><a href="#">水瀬なずな</a> / <a href="#">早乙女しおん</a></td></tr>
    <tr><th>年齢指定</th><td><div class="work_genre"><span class="icon_GEN">全年齢</span></div></td></tr>
  </table>
  <div class="main_genre">
    <a href="https://www.dlsite.com/maniax/fs/=/genre/123/from/work.genre">耳かき</a>
    <a href="/maniax/fsr/=/genre/456/from/work.genre">バイノーラル</a>
    <a href="/maniax/campaign/award">DLsiteアワード！！注目マンガ・CG作品の特集です！</a>
    <a href="/maniax/fs/=/genre/999/from/work.genre"> </a>
  </div>
  <div class="product-slider-data">
    <div data-src="//img.dlsite.jp/modpub/images2/work/doujin/RJ900000/RJ899999_img_main.jpg"></div>
  </div>
</body></html>`;

test("parseDlsiteHtml: 正常HTMLフィクスチャから各情報を抽出する", () => {
  const result = parseDlsiteHtml(SAMPLE_HTML, "RJ899999");
  assert.equal(result.ok, true);
  if (!result.ok) return;
  const info = result.info;
  assert.equal(info.title, "耳元ささやきの夜");
  assert.equal(info.circle, "夜想曲");
  assert.deepEqual(info.cvs, ["水瀬なずな", "早乙女しおん"]);
  assert.deepEqual(info.genreTags, ["耳かき", "バイノーラル"]);
  assert.equal(info.ageRating, "全年齢");
  assert.equal(
    info.coverUrl,
    "https://img.dlsite.jp/modpub/images2/work/doujin/RJ900000/RJ899999_img_main.jpg",
  );
  assert.equal(info.url, "https://www.dlsite.com/maniax/work/=/product_id/RJ899999.html");
});

// 2026-11 時点の実ページ（Vue 構造）から必要部分を切り出し、CV・リンクなどを加工したもの
const VUE_HTML = `
<html><head>
  <meta property="og:image" content="https://img.dlsite.jp/modpub/images2/work/doujin/RJ01128000/RJ01127138_img_main.jpg">
</head><body>
  <div class="popular-keywords-list"><a href="/home/fsr/=/genre/048/from/top.hotword">行外のジャンルリンク</a></div>
  <h1 id="work_name" class="headline__title" data-v-b60c1239>  【CV:上田麗奈】初恋のお姉さん  </h1>
  <dl class="c-productInfo__gridContext c-productInfoPc__list c-productInfoPc__list--maker">
    <div class="c-productInfo__item c-productInfo__item--maker"><dt class="c-productInfo__key">サークル名</dt><dd class="c-productInfo__value"><div class="c-productInfo__maker"><a href="https://www.dlsite.com/maniax/circle/profile/=/maker_id/RG01010460.html" class="c-productInfo__makerName">Spica(スピカ)</a></div></dd></div>
  </dl>
  <dl class="c-productInfo__gridContext c-productInfoPc__list c-productInfoPc__list--outline">
    <div class="c-productInfo__item"><dt class="c-productInfo__key">作者</dt><dd class="c-productInfo__value"><span><a href="/maniax/fsr/=/keyword_creater/%22a%22">式結祈</a></span></dd></div>
    <div class="c-productInfo__item"><dt class="c-productInfo__key">声優</dt><dd class="c-productInfo__value"><span><a href="/maniax/fsr/=/keyword_creater/%22b%22">上田麗奈</a></span><span><a href="/maniax/fsr/=/keyword_creater/%22c%22">森瀬つぐみ</a></span></dd></div>
    <div class="c-productInfo__item"><dt class="c-productInfo__key">年齢指定</dt><dd class="c-productInfo__value"><span class="label_all label_M">全年齢</span></dd></div>
    <div class="c-productInfo__item"><dt class="c-productInfo__key">ジャンル</dt><dd class="c-productInfo__value"><div class="flex gap_elements flex_wrap"><a href="/home/fsr/=/genre/497/from/work.genre/ana_flg/all/" class="tag_general tag_M">ASMR</a><a href="/home/fsr/=/genre/220/from/work.genre/ana_flg/all/" class="tag_general tag_M">お姉さん</a><a href="/maniax/campaign/award" class="tag_general tag_M">特集</a></div></dd></div>
  </dl>
</body></html>`;

test("parseDlsiteHtml: 新構造（Vue）のHTMLから各情報を抽出する", () => {
  const result = parseDlsiteHtml(VUE_HTML, "RJ01127138");
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(result.info, {
    rjCode: "RJ01127138",
    title: "【CV:上田麗奈】初恋のお姉さん",
    circle: "Spica(スピカ)",
    cvs: ["上田麗奈", "森瀬つぐみ"],
    genreTags: ["ASMR", "お姉さん"],
    ageRating: "全年齢",
    coverUrl: "https://img.dlsite.jp/modpub/images2/work/doujin/RJ01128000/RJ01127138_img_main.jpg",
    url: "https://www.dlsite.com/maniax/work/=/product_id/RJ01127138.html",
  });
});

test("parseDlsiteHtml: 新旧どちらの構造か判別できないHTMLはparse_error", () => {
  const unknown = parseDlsiteHtml(
    '<html><body><h1 id="work_name">タイトル</h1></body></html>',
    "RJ000002",
  );
  assert.deepEqual(unknown, {
    ok: false,
    kind: "parse_error",
    message: "DLsite作品ページの構造を判別できませんでした（RJ000002）",
  });
  const both = parseDlsiteHtml(
    SAMPLE_HTML.replace("</body>", '<dl class="c-productInfo__gridContext"></dl></body>'),
    "RJ000003",
  );
  assert.deepEqual(both, {
    ok: false,
    kind: "parse_error",
    message: "DLsite作品ページの構造を判別できませんでした（RJ000003）",
  });
});

test("parseDlsiteHtml: サークルが取れないHTMLはparse_error（新旧どちらの構造でも）", () => {
  const withoutCircle = {
    legacy: SAMPLE_HTML.replace(/<span class="maker_name">.*?<\/span>/, ""),
    vue: VUE_HTML.replace(/<a [^>]*c-productInfo__makerName[^>]*>.*?<\/a>/, ""),
  };
  for (const [name, html] of Object.entries(withoutCircle)) {
    assert.deepEqual(
      parseDlsiteHtml(html, "RJ000004"),
      {
        ok: false,
        kind: "parse_error",
        message: "DLsite作品ページからサークルを取得できませんでした（RJ000004）",
      },
      name,
    );
  }
});

test("parseDlsiteHtml: 年齢指定の行が無いHTMLはparse_error（新旧どちらの構造でも）", () => {
  const withoutAgeRow = {
    legacy: SAMPLE_HTML.replace(/<tr><th>年齢指定<\/th>.*?<\/tr>/, ""),
    vue: VUE_HTML.replace(
      /<div class="c-productInfo__item"><dt class="c-productInfo__key">年齢指定<\/dt>.*?<\/dd><\/div>/,
      "",
    ),
  };
  for (const [name, html] of Object.entries(withoutAgeRow)) {
    assert.deepEqual(
      parseDlsiteHtml(html, "RJ000005"),
      {
        ok: false,
        kind: "parse_error",
        message: "DLsite作品ページに年齢指定の行がありませんでした（RJ000005）",
      },
      name,
    );
  }
});

test("parseDlsiteHtml: タイトルが空のHTMLはparse_error", () => {
  const result = parseDlsiteHtml("<html><body>not found</body></html>", "RJ000001");
  assert.deepEqual(result, {
    ok: false,
    kind: "parse_error",
    message: "DLsite作品ページのタイトルを取得できませんでした（RJ000001）",
  });
});

function htmlWithAgeRating(raw: string): string {
  return `<html><body>
  <h1 id="work_name">タイトル</h1>
  <span class="maker_name"><a href="#">サークル</a></span>
  <table>
    <tr><th>年齢指定</th><td><div class="work_genre">${raw}</div></td></tr>
  </table>
</body></html>`;
}

test("normalizeDlsiteAgeRating: DLsiteの表記を全年齢/R15/R18へ寄せ、未知は捨てる", () => {
  assert.equal(normalizeDlsiteAgeRating("全年齢"), "全年齢");
  assert.equal(normalizeDlsiteAgeRating(" 全年齢向け "), "全年齢");
  assert.equal(normalizeDlsiteAgeRating("R-15"), "R15");
  assert.equal(normalizeDlsiteAgeRating("R15"), "R15");
  assert.equal(normalizeDlsiteAgeRating("R18"), "R18");
  assert.equal(normalizeDlsiteAgeRating("R-18"), "R18");
  assert.equal(normalizeDlsiteAgeRating("18禁"), "R18");
  assert.equal(normalizeDlsiteAgeRating("PG12"), null);
  assert.equal(normalizeDlsiteAgeRating(" "), null);
});

test("parseDlsiteHtml: 年齢指定のR-15・R18・18禁を正規化する", () => {
  const r15 = parseDlsiteHtml(
    htmlWithAgeRating(
      '<a href="/maniax/fsr/=/age_category/2/"><span class="icon_R15" title="R-15">R-15</span></a>',
    ),
    "RJ000015",
  );
  assert.equal(r15.ok, true);
  if (r15.ok) assert.equal(r15.info.ageRating, "R15");

  const r18 = parseDlsiteHtml(
    htmlWithAgeRating(
      '<a href="/girls/fsr/=/age_category/3/"><span class="icon_ADL" title="R18">R18</span></a>',
    ),
    "RJ000018",
  );
  assert.equal(r18.ok, true);
  if (r18.ok) assert.equal(r18.info.ageRating, "R18");

  const adult = parseDlsiteHtml(
    htmlWithAgeRating('<span class="icon_ADO">18禁</span>'),
    "RJ000019",
  );
  assert.equal(adult.ok, true);
  if (adult.ok) assert.equal(adult.info.ageRating, "R18");
});

test("parseDlsiteHtml: 年齢指定の行はあるが表記が未知ならnullでparse_errorにしない", () => {
  const legacy = parseDlsiteHtml(htmlWithAgeRating("指定なし"), "RJ000021");
  assert.equal(legacy.ok, true);
  if (legacy.ok) assert.equal(legacy.info.ageRating, null);

  const vue = parseDlsiteHtml(VUE_HTML.replace("全年齢", "指定なし"), "RJ000022");
  assert.equal(vue.ok, true);
  if (vue.ok) assert.equal(vue.info.ageRating, null);
});

test("listDlsiteMissingFields: 任意フィールドの欠落を検出する", () => {
  assert.deepEqual(
    listDlsiteMissingFields({
      rjCode: "RJ900001",
      title: "タイトル",
      circle: null,
      cvs: [],
      genreTags: [],
      ageRating: null,
      coverUrl: null,
      url: "",
    }),
    ["circle", "cvs", "genreTags", "ageRating", "coverUrl"],
  );
  assert.deepEqual(
    listDlsiteMissingFields({
      rjCode: "RJ900001",
      title: "タイトル",
      circle: "夜想曲",
      cvs: ["cv"],
      genreTags: ["genre"],
      ageRating: "R18",
      coverUrl: "https://img.dlsite.jp/a.jpg",
      url: "",
    }),
    [],
  );
});

test("DLsite: パース成功時の欠落フィールドをwarnイベントとして記録する", async (t) => {
  const lib = makeSampleLibrary();
  const dir = makeTestDirectory("dlsite-parse-missing-fields");
  t.after(lib.cleanup);
  t.after(dir.cleanup);
  const logs: Array<Record<string, unknown>> = [];
  const adapter = dir.own(
    createRealAdapter({
      database: { kind: "memory" },
      dlsiteCache: { path: join(dir.path, "cache.sqlite") },
      dlsiteRequestConfig: FAST_DLSITE_REQUEST_CONFIG,
      dlsiteSchedulerDependencies: {
        logger: (event) => logs.push(event),
        ...mockDlsiteTransport({
          html: () =>
            htmlResponse(
              '<html><body><h1 id="work_name">タイトルのみ</h1><span class="maker_name"><a href="#">サークル</a></span><table><tr><th>年齢指定</th><td></td></tr></table></body></html>',
            ),
        }),
      },
    }),
  );
  await configureRoot(adapter, lib.root);
  await runScan(adapter);
  const result = await adapter.dlsiteFetch(lib.existingWorkId);
  assert.equal(result.ok, true);
  const missing = logs.filter((event) => event.event === "dlsite_parse_fields_missing");
  assert.equal(missing.length, 1);
  assert.deepEqual(missing[0]?.missingFields, ["cvs", "genreTags", "ageRating", "coverUrl"]);
  assert.equal(missing[0]?.productCode, "RJ900002");
});

test("DLsite: キャッシュ判定ログに理由を含める", async (t) => {
  const lib = makeSampleLibrary();
  const dir = makeTestDirectory("dlsite-cache-reason-log");
  t.after(lib.cleanup);
  t.after(dir.cleanup);
  let now = 1_000;
  const logs: Array<Record<string, unknown>> = [];
  const adapter = dir.own(
    createRealAdapter({
      database: { kind: "memory" },
      dlsiteCache: { path: join(dir.path, "cache.sqlite"), ttlsMs: { ok: 10 }, clock: () => now },
      dlsiteRequestConfig: FAST_DLSITE_REQUEST_CONFIG,
      dlsiteSchedulerDependencies: {
        logger: (event) => logs.push(event),
        ...mockDlsiteTransport({ html: () => htmlResponse(SAMPLE_HTML) }),
      },
    }),
  );
  await configureRoot(adapter, lib.root);
  await runScan(adapter);
  await adapter.dlsiteFetch(lib.existingWorkId);
  const firstMiss = logs.find((event) => event.event === "dlsite_cache_miss");
  assert.equal(firstMiss?.reason, "not_cached");

  logs.length = 0;
  await adapter.dlsiteFetch(lib.existingWorkId);
  const cacheHit = logs.find((event) => event.event === "dlsite_cache_hit");
  assert.equal(cacheHit?.reason, "ttl_valid");

  now += 11;
  logs.length = 0;
  await adapter.dlsiteFetch(lib.existingWorkId);
  const expiredMiss = logs.find((event) => event.event === "dlsite_cache_miss");
  assert.equal(expiredMiss?.reason, "ttl_expired");

  logs.length = 0;
  await adapter.dlsiteFetch(lib.existingWorkId, true);
  const forceHit = logs.find((event) => event.event === "dlsite_cache_hit");
  assert.equal(forceHit?.reason, "ttl_valid");
});

test("fetchDlsiteHtml: HTTP 404 / 通信エラーを分類する", async (t) => {
  const lib = makeSampleLibrary();
  t.after(lib.cleanup);
  const dir = makeTestDirectory("dlsite-html-classify");
  t.after(dir.cleanup);

  const notFoundAdapter = createTestRealAdapter({
    database: { kind: "memory" },
    dlsiteCache: { path: join(dir.path, "not-found.sqlite") },
    dlsiteRequestConfig: FAST_DLSITE_REQUEST_CONFIG,
    dlsiteSchedulerDependencies: mockDlsiteTransport({
      html: () => htmlResponse("<html></html>", 404),
    }),
  });
  await configureRoot(notFoundAdapter, lib.root);
  await runScan(notFoundAdapter);
  const notFound = await notFoundAdapter.dlsiteFetch(lib.existingWorkId);
  assert.equal(notFound.ok, false);
  if (!notFound.ok) assert.equal(notFound.kind, "not_found");
  await notFoundAdapter.close();

  const networkAdapter = createTestRealAdapter({
    database: { kind: "memory" },
    dlsiteCache: { path: join(dir.path, "network.sqlite") },
    dlsiteRequestConfig: FAST_DLSITE_REQUEST_CONFIG,
    dlsiteSchedulerDependencies: mockDlsiteTransport({
      html: () => {
        throw new TypeError("connection reset");
      },
    }),
  });
  await configureRoot(networkAdapter, lib.root);
  await runScan(networkAdapter);
  const networkError = await networkAdapter.dlsiteFetch(lib.existingWorkId);
  assert.equal(networkError.ok, false);
  if (!networkError.ok) assert.equal(networkError.kind, "error");
  await networkAdapter.close();
});

test("fetchDlsiteHtml / fetchDlsiteCover: User-Agentを指定・既定値で切り替える", async () => {
  const customUa = "custom-test-agent/1.0";
  const jpegBody = () =>
    new Response(new Uint8Array([0xff, 0xd8]), {
      status: 200,
      headers: { "content-type": "image/jpeg" },
    });

  await fetchDlsiteHtml(
    "RJ000001",
    async (_url, init) => {
      assert.equal(new Headers(init?.headers).get("User-Agent"), customUa);
      return new Response("<html></html>", { status: 200 });
    },
    Number.MAX_SAFE_INTEGER,
    Number.MAX_SAFE_INTEGER,
    customUa,
  );
  await fetchDlsiteCover(
    "https://img.dlsite.jp/a.jpg",
    async (_url, init) => {
      assert.equal(new Headers(init?.headers).get("User-Agent"), customUa);
      return jpegBody();
    },
    Number.MAX_SAFE_INTEGER,
    customUa,
  );

  await fetchDlsiteHtml("RJ000001", async (_url, init) => {
    assert.equal(new Headers(init?.headers).get("User-Agent"), DEFAULT_DLSITE_USER_AGENT);
    return new Response("<html></html>", { status: 200 });
  });
  await fetchDlsiteCover("https://img.dlsite.jp/a.jpg", async (_url, init) => {
    assert.equal(new Headers(init?.headers).get("User-Agent"), DEFAULT_DLSITE_USER_AGENT);
    return jpegBody();
  });
});

test("detectRjCode: フォルダー名優先・大文字化・桁数", () => {
  assert.equal(detectRjCode(["RJ900001_テスト作品", "別タイトル RJ123456"]), "RJ900001");
  assert.equal(detectRjCode(["タイトルのみ", "[rj01234567] 作品"]), "RJ01234567");
  assert.equal(detectRjCode(["RJ123 桁不足", "なし"]), null);
});

test("detectRjCode: VJコードのフォルダー名は自動検出しない（フォルダー名検出はRJのみ）", () => {
  assert.equal(detectRjCode(["VJ014780_商業作品"]), null);
});

test("dlsiteWorkUrl: RJコードはmaniax、VJコードはproのURLを組み立てる", () => {
  assert.equal(
    dlsiteWorkUrl("RJ123456"),
    "https://www.dlsite.com/maniax/work/=/product_id/RJ123456.html",
  );
  assert.equal(
    dlsiteWorkUrl("VJ014780"),
    "https://www.dlsite.com/pro/work/=/product_id/VJ014780.html",
  );
  assert.equal(
    dlsiteWorkUrl("vj014780"),
    "https://www.dlsite.com/pro/work/=/product_id/vj014780.html",
  );
});

test("dlsiteStateUpdateBodySchema: RJ/VJコードの手動入力を受け付け、それ以外は拒否する", () => {
  const rj = dlsiteStateUpdateBodySchema.safeParse({ sourceRevision: "r1", rjCode: "rj1234567" });
  assert.equal(rj.success, true);
  if (rj.success) assert.equal(rj.data.rjCode, "RJ1234567");

  const vj = dlsiteStateUpdateBodySchema.safeParse({ sourceRevision: "r1", rjCode: "vj014780" });
  assert.equal(vj.success, true);
  if (vj.success) assert.equal(vj.data.rjCode, "VJ014780");

  const none = dlsiteStateUpdateBodySchema.safeParse({ sourceRevision: "r1", rjCode: "" });
  assert.equal(none.success, true);
  if (none.success) assert.equal(none.data.rjCode, "");
  assert.equal(
    dlsiteStateUpdateBodySchema.safeParse({ sourceRevision: "r1", rjCode: null }).success,
    false,
  );

  const tooShort = dlsiteStateUpdateBodySchema.safeParse({ sourceRevision: "r1", rjCode: "VJ123" });
  assert.equal(tooShort.success, false);

  const unknownPrefix = dlsiteStateUpdateBodySchema.safeParse({
    sourceRevision: "r1",
    rjCode: "BJ123456",
  });
  assert.equal(unknownPrefix.success, false);
});

test("dlsiteInfoTags: ageRating を rating タグにする", () => {
  const info: DlsiteWorkInfo = {
    rjCode: "RJ900002",
    title: "x",
    circle: null,
    cvs: [],
    genreTags: [],
    ageRating: "R18",
    coverUrl: null,
    url: "",
  };
  assert.deepEqual(dlsiteInfoTags(info), nts(["rating/R18"]));
});

test("mergeAppliedDlsiteTags: 複数値prefix（cv・genre）は加算する", () => {
  assert.deepEqual(
    mergeAppliedDlsiteTags(nts(["cv/水瀬なずな"]), nts(["cv/新CV"])),
    nts(["cv/水瀬なずな", "cv/新CV"]),
  );
});

test("mergeAppliedDlsiteTags: 単一値prefix（サークル・rating）は既存の同prefixタグを置き換える", () => {
  assert.deepEqual(
    mergeAppliedDlsiteTags(nts(["サークル/夜想曲", "cv/水瀬なずな"]), nts(["サークル/満月堂"])),
    nts(["cv/水瀬なずな", "サークル/満月堂"]),
  );
});

test("dlsiteApply: タグマージとメタ書き戻し（カバー DL なし）", async (t) => {
  const lib = makeSampleLibrary();
  t.after(lib.cleanup);
  const adapter = lib.own(
    createTestRealAdapter({
      database: { kind: "memory" },
      dlsiteRequestConfig: FAST_DLSITE_REQUEST_CONFIG,
      dlsiteSchedulerDependencies: mockDlsiteTransport({
        html: (code) =>
          htmlResponse(
            sampleWorkHtml(code, {
              title: "DLsite から取得したタイトル",
              circle: "夜想曲",
              cvs: ["水瀬なずな"],
              genres: ["耳かき", "睡眠"],
              cover: false,
            }),
          ),
      }),
    }),
  );
  await configureRoot(adapter, lib.root);
  await runScan(adapter);

  const fetched = await fetchDlsiteForWork(adapter, lib.existingWorkId, "RJ900002");
  const info = fetched.info;
  const ok = await applyFetchedDlsite(adapter, lib.existingWorkId, fetched, {
    title: true,
    tags: nts(["サークル/夜想曲", "cv/水瀬なずな", "genre/耳かき", "genre/睡眠"]),
    url: true,
  });
  assert.ok(ok);

  const work = await adapter.getWork(lib.existingWorkId);
  assert.equal(work?.title, "DLsite から取得したタイトル");
  assert.ok(work?.tags.some((t) => t === "genre/耳かき"));
  assert.ok(work?.tags.some((t) => t === "genre/睡眠"));
  // 既存タグの重複なし
  assert.equal(work?.tags.filter((t) => t === "cv/水瀬なずな").length, 1);

  const meta = JSON.parse(readFileSync(join(work!.physicalPath, "mimimilli.json"), "utf-8")) as {
    title: string;
    tags: string[];
    urls: { label: string; url: string }[];
  };
  assert.equal(meta.title, "DLsite から取得したタイトル");
  assert.deepEqual(meta.tags, work!.tags);
  assert.deepEqual(work?.urls, [{ label: "DLsite", url: info.url }]);
  assert.deepEqual(meta.urls, work?.urls);
  assert.equal(work?.dlsite.status, "applied");
  assert.ok(work?.dlsite.appliedTags.length > 0);
  const metaDlsite = JSON.parse(readFileSync(join(work!.physicalPath, "mimimilli.json"), "utf-8"))
    .dlsite as Record<string, unknown>;
  assert.equal(metaDlsite.status, "applied");
  // meta正本のdlsiteはrjCode/status/appliedTagsだけを持つ専用型で、取得失敗・試行時刻などの
  // 一時状態はそもそもフィールドとして書き込まれない（ADR-0027）。
  assert.equal("lastAttemptAt" in metaDlsite, false);
  assert.equal("error" in metaDlsite, false);
  assert.equal("errorKind" in metaDlsite, false);
});

test("updateDlsiteState: RJコード修正とskipped切替をメタへ保存する", async (t) => {
  const lib = makeSampleLibrary();
  t.after(lib.cleanup);
  const adapter = lib.own(createTestRealAdapter({ database: { kind: "memory" } }));
  await configureRoot(adapter, lib.root);
  await runScan(adapter);

  const skipped = await adapter.updateDlsiteState(lib.existingWorkId, {
    sourceRevision: (await adapter.getWorkEditSnapshot(lib.existingWorkId))!.sourceRevision,
    rjCode: "RJ1234567",
    skipped: true,
  });
  assert.equal(skipped?.snapshot.dlsite.rjCode, "RJ1234567");
  assert.equal(skipped?.snapshot.dlsite.status, "skipped");
  const meta = JSON.parse(
    readFileSync(join(skipped!.snapshot.physicalPath, "mimimilli.json"), "utf-8"),
  );
  assert.deepEqual(meta.dlsite, skipped?.snapshot.dlsite);

  const enabled = await adapter.updateDlsiteState(lib.existingWorkId, {
    sourceRevision: (await adapter.getWorkEditSnapshot(lib.existingWorkId))!.sourceRevision,
    skipped: false,
  });
  assert.equal(enabled?.snapshot.dlsite.status, "none");
});

test("updateDlsiteState: 同じRJコードの再送信ではcache由来の取得失敗表示を保持する", async (t) => {
  const lib = makeSampleLibrary();
  t.after(lib.cleanup);
  const adapter = lib.own(
    createTestRealAdapter({
      database: { kind: "memory" },
      dlsiteRequestConfig: FAST_DLSITE_REQUEST_CONFIG,
      dlsiteSchedulerDependencies: mockDlsiteTransport({
        html: () => htmlResponse("<html>404</html>", 404),
      }),
    }),
  );
  await configureRoot(adapter, lib.root);
  await runScan(adapter);

  // 一括取得を失敗させ、DLsiteキャッシュへ not_found を記録する。
  const bulk = await fetchDlsiteOfWorks(adapter, [lib.existingWorkId]);
  assert.equal(bulk.failed, 1);
  const before = await adapter.getWork(lib.existingWorkId);
  assert.equal(before?.dlsite.status, "not_found");
  assert.ok(before?.dlsite.error);

  // 同じRJコードを再送信するだけの操作（情報欄の DLsite の「コードを保存」相当）。
  const snapshot = await adapter.getWorkEditSnapshot(lib.existingWorkId);
  const rjCode = snapshot!.dlsite.rjCode;
  assert.equal(rjCode, "RJ900002");
  await adapter.updateDlsiteState(lib.existingWorkId, {
    sourceRevision: snapshot!.sourceRevision,
    rjCode: rjCode!,
  });

  // meta正本の連携分類はnoneのまま（cacheの失敗はmetaへ書かない）。
  const afterSnapshot = await adapter.getWorkEditSnapshot(lib.existingWorkId);
  assert.equal(afterSnapshot?.dlsite.status, "none");

  // catalog投影はmeta linkage(none) + cacheの失敗記録を合成するため、取得失敗表示が残る。
  const after = await adapter.getWork(lib.existingWorkId);
  assert.equal(after?.dlsite.status, "not_found");
  assert.ok(after?.dlsite.error);
});

test("updateDlsiteState: RJコード変更で旧状態をリセットし一括取得対象に戻す", async (t) => {
  const lib = makeSampleLibrary();
  t.after(lib.cleanup);
  const adapter = lib.own(
    createTestRealAdapter({
      database: { kind: "memory" },
      dlsiteRequestConfig: FAST_DLSITE_REQUEST_CONFIG,
      dlsiteSchedulerDependencies: mockDlsiteTransport({
        html: (code) => htmlResponse(sampleWorkHtml(code, { title: `取得 ${code}`, cover: false })),
      }),
    }),
  );
  await configureRoot(adapter, lib.root);
  await runScan(adapter);

  const before = await adapter.getWork(lib.existingWorkId);
  const metaPath = join(before!.physicalPath, "mimimilli.json");
  const meta = JSON.parse(readFileSync(metaPath, "utf-8"));
  meta.dlsite = {
    rjCode: "RJ900002",
    status: "applied",
    lastAttemptAt: "2026-06-10T12:00:00.000Z",
    error: null,
    errorKind: null,
    appliedTags: ["genre/旧タグ"],
  };
  writeFileSync(metaPath, JSON.stringify(meta, null, 2));
  await runScan(adapter);

  const unchanged = await adapter.updateDlsiteState(lib.existingWorkId, {
    sourceRevision: (await adapter.getWorkEditSnapshot(lib.existingWorkId))!.sourceRevision,
    rjCode: "RJ900002",
  });
  assert.equal(unchanged?.snapshot.dlsite.status, "applied");
  assert.deepEqual(unchanged?.snapshot.dlsite.appliedTags, ["genre/旧タグ"]);

  const updated = await adapter.updateDlsiteState(lib.existingWorkId, {
    sourceRevision: (await adapter.getWorkEditSnapshot(lib.existingWorkId))!.sourceRevision,
    rjCode: "RJ888888",
  });
  assert.equal(updated?.snapshot.dlsite.rjCode, "RJ888888");
  assert.equal(updated?.snapshot.dlsite.status, "none");
  assert.deepEqual(updated?.snapshot.dlsite.appliedTags, []);

  const bulk = await fetchDlsiteOfWorks(adapter, [lib.existingWorkId]);
  assert.equal(bulk.fetched, 1);
  assert.equal(bulk.skipped, 0);
});

test("dlsiteFetch: 存在しない作品はnot_found", async (t) => {
  const lib = makeSampleLibrary();
  t.after(lib.cleanup);
  const adapter = lib.own(createTestRealAdapter({ database: { kind: "memory" } }));
  await configureRoot(adapter, lib.root);
  await runScan(adapter);
  // 既存メタ作品はフォルダー名 RJ900002… なので、タイトル・パスとも RJ なしに変更してから検証
  const snap = await adapter.getWorkEditSnapshot(lib.existingWorkId);
  await adapter.patchWorkSource(lib.existingWorkId, {
    sourceRevision: snap!.sourceRevision,
    title: "コードなし作品",
  });
  const generatedFree = await adapter.dlsiteFetch("no-such-work");
  assert.equal(generatedFree.ok, false);
  if (!generatedFree.ok) assert.equal(generatedFree.kind, "not_found");
});

test("DLsite取得はタイトル・タグを自動適用せず、mimimilli.jsonのexact bytesとcatalogを維持する", async (t) => {
  const lib = makeSampleLibrary();
  t.after(lib.cleanup);
  const calls: number[] = [];
  let clock = 0;
  const adapter = lib.own(
    createTestRealAdapter({
      database: { kind: "memory" },
      dlsiteRequestConfig: { ...FAST_DLSITE_REQUEST_CONFIG, requestIntervalMs: 40 },
      dlsiteSchedulerDependencies: {
        now: () => clock,
        sleep: async (ms: number) => {
          clock += ms;
        },
        ...mockDlsiteTransport({
          html: (code) => {
            calls.push(clock);
            return htmlResponse(
              sampleWorkHtml(code, {
                title: `DLsite取得タイトル ${code}`,
                genres: ["削除済み", "新着"],
                circle: "サークル",
                cvs: false,
                cover: false,
              }),
            );
          },
        }),
      },
    }),
  );
  await configureRoot(adapter, lib.root);
  await runScan(adapter);
  const registered = await registerCandidates(
    adapter,
    (await listCandidates(adapter)).map((candidate) => candidate.path),
    REGISTER_ALL,
  );
  const candidateId = registered.registered[0]!.workId;
  const beforeExisting = await adapter.getWork(lib.existingWorkId);
  const beforeCandidate = await adapter.getWork(candidateId!);
  const metaPath = join(beforeExisting!.physicalPath, "mimimilli.json");
  const beforeBytes = readFileSync(metaPath);

  const result = await fetchDlsiteOfWorks(adapter, undefined);
  assert.equal(result.fetched, 2);
  assert.ok(calls[1]! - calls[0]! >= 40, `request interval: ${calls[1]! - calls[0]!}ms`);

  const existing = await adapter.getWork(lib.existingWorkId);
  assert.equal(existing?.title, beforeExisting?.title);
  assert.deepEqual(existing?.tags, beforeExisting?.tags);
  assert.deepEqual(readFileSync(metaPath), beforeBytes);
  const generated = await adapter.getWork(candidateId!);
  assert.equal(generated?.title, beforeCandidate?.title);
  assert.deepEqual(generated?.tags, beforeCandidate?.tags);
});

test("DLsite取得はcache TTLとskipped状態を利用し、mimimilli.jsonを変更しない", async (t) => {
  const lib = makeSampleLibrary();
  const dir = makeTestDirectory("dlsite-bulk-target-ttl");
  t.after(lib.cleanup);
  t.after(dir.cleanup);
  let calls = 0;
  let now = 1_000;
  const adapter = dir.own(
    createRealAdapter({
      database: { kind: "memory" },
      dlsiteRequestConfig: FAST_DLSITE_REQUEST_CONFIG,
      dlsiteCache: {
        path: join(dir.path, "cache.sqlite"),
        ttlsMs: { not_found: 30 },
        clock: () => now,
      },
      dlsiteSchedulerDependencies: mockDlsiteTransport({
        html: () => {
          calls += 1;
          return htmlResponse("<html>404</html>", 404);
        },
      }),
    }),
  );
  await configureRoot(adapter, lib.root);
  await runScan(adapter);
  const registered = await registerCandidates(
    adapter,
    (await listCandidates(adapter)).map((candidate) => candidate.path),
    REGISTER_ALL,
  );
  const candidateId = registered.registered[0]!.workId;
  await adapter.updateDlsiteState(candidateId!, {
    sourceRevision: (await adapter.getWorkEditSnapshot(candidateId!))!.sourceRevision,
    skipped: true,
  });
  const first = await fetchDlsiteOfWorks(adapter, undefined);
  assert.equal(first.failed, 1);
  assert.equal(first.skipped, 1);
  assert.equal(calls, 1);
  const failedWork = await adapter.getWork(lib.existingWorkId);
  assert.equal(failedWork?.dlsite.status, "not_found");

  // TTL内の2回目はキャッシュされたnot_foundを返し、HTTPは発生しない。
  const second = await fetchDlsiteOfWorks(adapter, undefined);
  assert.equal(second.fetched, 0);
  assert.equal(second.failed, 1);
  assert.equal(calls, 1);

  // TTL境界を超えたら再取得する。
  now += 31;
  const third = await fetchDlsiteOfWorks(adapter, undefined);
  assert.equal(third.failed, 1);
  assert.equal(calls, 2);

  const metaPath = join(
    (await adapter.getWork(lib.existingWorkId))!.physicalPath,
    "mimimilli.json",
  );
  const bytesBefore = readFileSync(metaPath);
  const fourth = await fetchDlsiteOfWorks(adapter, undefined);
  assert.equal(fourth.failed, 1);
  assert.equal(fourth.skipped, 1);
  assert.equal(calls, 2);
  assert.deepEqual(readFileSync(metaPath), bytesBefore);
});

test("DLsite HTMLキャッシュ: 手動fetchはhitでHTTPせず、single-flightを扱い、forceでもokのsnapshotは使う", async (t) => {
  const lib = makeSampleLibrary();
  const dir = makeTestDirectory("dlsite-cache-integration");
  t.after(lib.cleanup);
  t.after(dir.cleanup);
  let calls = 0;
  let resolveFetch!: () => void;
  const pending = new Promise<void>((resolve) => (resolveFetch = resolve));
  const adapter = dir.own(
    createRealAdapter({
      database: { kind: "memory" },
      dlsiteCache: { path: join(dir.path, "dlsite-cache.sqlite") },
      dlsiteSchedulerDependencies: mockDlsiteTransport({
        html: async () => {
          calls += 1;
          if (calls === 1) await pending;
          return htmlResponse(SAMPLE_HTML);
        },
      }),
    }),
  );
  await configureRoot(adapter, lib.root);
  await runScan(adapter);
  const first = adapter.dlsiteFetch(lib.existingWorkId);
  const second = adapter.dlsiteFetch(lib.existingWorkId);
  resolveFetch();
  assert.equal((await first).ok, true);
  assert.equal((await second).ok, true);
  assert.equal(calls, 1);
  assert.equal((await adapter.dlsiteFetch(lib.existingWorkId)).ok, true);
  assert.equal(calls, 1);
  assert.equal((await adapter.dlsiteFetch(lib.existingWorkId, true)).ok, true);
  assert.equal(calls, 1);
});

test("offline結果はcache-onlyで、mimimilli.jsonのexact bytesを変更しない", async (t) => {
  const lib = makeSampleLibrary();
  const dir = makeTestDirectory("dlsite-offline");
  t.after(lib.cleanup);
  t.after(dir.cleanup);
  const cache = { path: join(dir.path, "cache.sqlite") };
  let calls = 0;
  const offline = createRealAdapter({
    database: { kind: "memory" },
    dlsiteCache: cache,
    dlsiteRequestConfig: {
      ...DEFAULT_DLSITE_REQUEST_CONFIG,
      offline: true,
      requestIntervalMs: 0,
      retryCount: 0,
      maxBackoffMs: 0,
      timeoutMs: 1_000,
    },
    dlsiteSchedulerDependencies: mockDlsiteTransport({
      html: () => {
        calls += 1;
        return htmlResponse(SAMPLE_HTML);
      },
    }),
  });
  await configureRoot(offline, lib.root);
  await runScan(offline);
  const offlineMetaPath = join(
    (await offline.getWork(lib.existingWorkId))!.physicalPath,
    "mimimilli.json",
  );
  const offlineBytes = readFileSync(offlineMetaPath);
  const miss = await offline.dlsiteFetch(lib.existingWorkId);
  assert.deepEqual(miss.ok, false);
  if (!miss.ok) assert.equal(miss.kind, "offline");
  const forced = await offline.dlsiteFetch(lib.existingWorkId, true);
  assert.deepEqual(forced.ok, false);
  if (!forced.ok) assert.equal(forced.kind, "offline");
  assert.equal(calls, 0);
  await assert.rejects(
    offline.fetchDlsiteProduct("RJ900002", { force: false }),
    DlsiteOfflineError,
  );
  assert.equal((await offline.getWork(lib.existingWorkId))?.dlsite.status, "none");
  assert.deepEqual(readFileSync(offlineMetaPath), offlineBytes);
  await offline.close();

  const online = createRealAdapter({
    database: { kind: "memory" },
    dlsiteCache: cache,
    dlsiteRequestConfig: {
      ...DEFAULT_DLSITE_REQUEST_CONFIG,
      offline: false,
      requestIntervalMs: 0,
      retryCount: 0,
      maxBackoffMs: 0,
      timeoutMs: 1_000,
    },
    dlsiteSchedulerDependencies: mockDlsiteTransport({
      html: () => {
        calls += 1;
        return htmlResponse(SAMPLE_HTML);
      },
    }),
  });
  await configureRoot(online, lib.root);
  await runScan(online);
  assert.equal((await online.dlsiteFetch(lib.existingWorkId)).ok, true);
  assert.equal(calls, 1);
  await online.close();

  const cachedOffline = dir.own(
    createRealAdapter({
      database: { kind: "memory" },
      dlsiteCache: cache,
      dlsiteRequestConfig: {
        ...DEFAULT_DLSITE_REQUEST_CONFIG,
        offline: true,
        requestIntervalMs: 0,
        retryCount: 0,
        maxBackoffMs: 0,
        timeoutMs: 1_000,
      },
      dlsiteSchedulerDependencies: mockDlsiteTransport({
        html: () => {
          calls += 1;
          return htmlResponse(SAMPLE_HTML);
        },
      }),
    }),
  );
  await configureRoot(cachedOffline, lib.root);
  await runScan(cachedOffline);
  assert.equal((await cachedOffline.dlsiteFetch(lib.existingWorkId)).ok, true);
  assert.equal(calls, 1);
});

test("DLsite HTMLキャッシュ: hitは取得時の解析結果を使い、解析結果が無いときだけ保存HTMLを解析する", async (t) => {
  const lib = makeSampleLibrary();
  const dir = makeTestDirectory("dlsite-parser-cache");
  t.after(lib.cleanup);
  t.after(dir.cleanup);
  let httpCalls = 0;
  const adapter = dir.own(
    createRealAdapter({
      database: { kind: "memory" },
      dlsiteRequestConfig: FAST_DLSITE_REQUEST_CONFIG,
      dlsiteCache: { path: join(dir.path, "cache.sqlite") },
      dlsiteSchedulerDependencies: mockDlsiteTransport({
        html: () => {
          httpCalls += 1;
          return htmlResponse(SAMPLE_HTML);
        },
      }),
    }),
  );
  await configureRoot(adapter, lib.root);
  await runScan(adapter);
  const first = await adapter.dlsiteFetch(lib.existingWorkId);
  assert.equal(httpCalls, 1);
  assert.equal(first.ok && first.info.title, "耳元ささやきの夜");

  const sqlite = new Database(join(dir.path, "cache.sqlite"));
  const row = sqlite
    .query("SELECT html_gzip FROM dlsite_html_snapshots WHERE product_code = ?")
    .get("RJ900002") as { html_gzip: Uint8Array } | null;
  assert.ok(row);
  const updatedHtml = SAMPLE_HTML.replace("耳元ささやきの夜", "キャッシュ差し替えタイトル");
  const updatedBytes = Buffer.from(updatedHtml);
  const updatedGzip = gzipSync(updatedBytes);
  sqlite.run(
    "UPDATE dlsite_html_snapshots SET html_gzip = ?, html_size = ? WHERE product_code = ?",
    [updatedGzip, updatedBytes.byteLength, "RJ900002"],
  );
  sqlite.close();

  const second = await adapter.dlsiteFetch(lib.existingWorkId);
  assert.equal(httpCalls, 1);
  assert.equal(second.ok && second.info.title, "耳元ささやきの夜");

  const reopened = new Database(join(dir.path, "cache.sqlite"));
  reopened.run("DELETE FROM dlsite_parsed_products WHERE product_code = ?", ["RJ900002"]);
  await reopened.close();

  const third = await adapter.dlsiteFetch(lib.existingWorkId);
  assert.equal(httpCalls, 1);
  assert.equal(third.ok && third.info.title, "キャッシュ差し替えタイトル");
});

test("DLsite HTMLキャッシュ: parse_errorは同じHTTPをretryしない", async (t) => {
  const lib = makeSampleLibrary();
  const dir = makeTestDirectory("dlsite-parse-no-retry");
  t.after(lib.cleanup);
  t.after(dir.cleanup);
  let calls = 0;
  const adapter = dir.own(
    createRealAdapter({
      database: { kind: "memory" },
      dlsiteCache: { path: join(dir.path, "cache.sqlite") },
      dlsiteRequestConfig: {
        ...DEFAULT_DLSITE_REQUEST_CONFIG,
        offline: false,
        requestIntervalMs: 0,
        retryCount: 3,
        maxBackoffMs: 1,
        timeoutMs: 1_000,
      },
      dlsiteSchedulerDependencies: mockDlsiteTransport({
        html: () => {
          calls += 1;
          return htmlResponse("<html></html>");
        },
      }),
    }),
  );
  await configureRoot(adapter, lib.root);
  await runScan(adapter);
  const result = await adapter.dlsiteFetch(lib.existingWorkId);
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.kind, "parse_error");
  assert.equal(calls, 1);
});

test("DLsite: parse_errorは実HTTP時だけdlsite_parse_errorをログする", async (t) => {
  const lib = makeSampleLibrary();
  const dir = makeTestDirectory("dlsite-parse-error-log");
  t.after(lib.cleanup);
  t.after(dir.cleanup);
  const logs: Array<Record<string, unknown>> = [];
  const adapter = dir.own(
    createRealAdapter({
      database: { kind: "memory" },
      dlsiteCache: { path: join(dir.path, "cache.sqlite") },
      dlsiteRequestConfig: {
        ...DEFAULT_DLSITE_REQUEST_CONFIG,
        offline: false,
        requestIntervalMs: 0,
        retryCount: 0,
        maxBackoffMs: 0,
        timeoutMs: 1_000,
      },
      dlsiteSchedulerDependencies: {
        logger: (event) => logs.push(event),
        ...mockDlsiteTransport({
          html: () => htmlResponse("<html></html>"),
        }),
      },
    }),
  );
  await configureRoot(adapter, lib.root);
  await runScan(adapter);
  const first = await adapter.dlsiteFetch(lib.existingWorkId);
  assert.equal(first.ok, false);
  assert.equal(logs.filter((event) => event.event === "dlsite_parse_error").length, 1);
  logs.length = 0;
  const second = await adapter.dlsiteFetch(lib.existingWorkId);
  assert.equal(second.ok, false);
  assert.equal(logs.filter((event) => event.event === "dlsite_parse_error").length, 0);
});

test("parse_errorはcacheに保存し、mimimilli.jsonへ状態を書かない", async (t) => {
  const lib = makeSampleLibrary();
  const dir = makeTestDirectory("dlsite-bulk-parse-error");
  t.after(lib.cleanup);
  t.after(dir.cleanup);
  const adapter = dir.own(
    createRealAdapter({
      database: { kind: "memory" },
      dlsiteCache: { path: join(dir.path, "cache.sqlite") },
      dlsiteRequestConfig: {
        ...DEFAULT_DLSITE_REQUEST_CONFIG,
        offline: false,
        requestIntervalMs: 0,
        retryCount: 0,
        maxBackoffMs: 0,
        timeoutMs: 1_000,
      },
      dlsiteSchedulerDependencies: mockDlsiteTransport({
        html: () => htmlResponse("<html></html>"),
      }),
    }),
  );
  await configureRoot(adapter, lib.root);
  await runScan(adapter);
  const metaPath = join(
    (await adapter.getWork(lib.existingWorkId))!.physicalPath,
    "mimimilli.json",
  );
  const bytesBefore = readFileSync(metaPath);
  const result = await fetchDlsiteOfWorks(adapter, [lib.existingWorkId]);
  assert.deepEqual(result, { fetched: 0, failed: 1, skipped: 0 });
  const work = await adapter.getWork(lib.existingWorkId);
  assert.equal(work?.dlsite.status, "error");
  assert.equal(work?.dlsite.errorKind, "parse_error");
  assert.deepEqual(readFileSync(metaPath), bytesBefore);
});

test("DLsite HTMLキャッシュ: cache missのforceは実行中の非force flightに合流しない", async (t) => {
  const lib = makeSampleLibrary();
  const dir = makeTestDirectory("dlsite-force-flight");
  t.after(lib.cleanup);
  t.after(dir.cleanup);
  let calls = 0;
  let release!: () => void;
  const pending = new Promise<void>((resolve) => (release = resolve));
  const adapter = dir.own(
    createRealAdapter({
      database: { kind: "memory" },
      dlsiteRequestConfig: FAST_DLSITE_REQUEST_CONFIG,
      dlsiteCache: { path: join(dir.path, "cache.sqlite") },
      dlsiteSchedulerDependencies: mockDlsiteTransport({
        html: async () => {
          calls += 1;
          await pending;
          return htmlResponse(SAMPLE_HTML);
        },
      }),
    }),
  );
  await configureRoot(adapter, lib.root);
  await runScan(adapter);
  const force = adapter.dlsiteFetch(lib.existingWorkId, true);
  const normal = adapter.dlsiteFetch(lib.existingWorkId);
  release();
  assert.equal((await force).ok, true);
  assert.equal((await normal).ok, true);
  assert.equal(calls, 2);
});

test("DLsite HTMLキャッシュ: 相乗り中の先着abortはその呼び出し元だけ失敗し他方は完了できる", async (t) => {
  const lib = makeSampleLibrary();
  const dir = makeTestDirectory("dlsite-flight-abort-first");
  t.after(lib.cleanup);
  t.after(dir.cleanup);
  let release!: () => void;
  const pending = new Promise<void>((resolve) => (release = resolve));
  let started!: () => void;
  const gate = new Promise<void>((resolve) => (started = resolve));
  const adapter = dir.own(
    createRealAdapter({
      database: { kind: "memory" },
      dlsiteRequestConfig: FAST_DLSITE_REQUEST_CONFIG,
      dlsiteCache: { path: join(dir.path, "cache.sqlite") },
      dlsiteSchedulerDependencies: mockDlsiteTransport({
        html: async () => {
          started();
          await pending;
          return htmlResponse(SAMPLE_HTML);
        },
      }),
    }),
  );
  await configureRoot(adapter, lib.root);
  await runScan(adapter);
  const controllerA = new AbortController();
  const promiseA = adapter.dlsiteFetch(lib.existingWorkId, true, { signal: controllerA.signal });
  const promiseB = adapter.dlsiteFetch(lib.existingWorkId);
  await gate;
  controllerA.abort();
  await assert.rejects(
    promiseA,
    (error: unknown) => error instanceof DOMException && error.name === "AbortError",
  );
  release();
  assert.equal((await promiseB).ok, true);
});

test("DLsite HTMLキャッシュ: 相乗り中の後着abortはその呼び出し元だけ失敗し先着は完了できる", async (t) => {
  const lib = makeSampleLibrary();
  const dir = makeTestDirectory("dlsite-flight-abort-second");
  t.after(lib.cleanup);
  t.after(dir.cleanup);
  let release!: () => void;
  const pending = new Promise<void>((resolve) => (release = resolve));
  let started!: () => void;
  const gate = new Promise<void>((resolve) => (started = resolve));
  const adapter = dir.own(
    createRealAdapter({
      database: { kind: "memory" },
      dlsiteRequestConfig: FAST_DLSITE_REQUEST_CONFIG,
      dlsiteCache: { path: join(dir.path, "cache.sqlite") },
      dlsiteSchedulerDependencies: mockDlsiteTransport({
        html: async () => {
          started();
          await pending;
          return htmlResponse(SAMPLE_HTML);
        },
      }),
    }),
  );
  await configureRoot(adapter, lib.root);
  await runScan(adapter);
  const controllerB = new AbortController();
  const promiseA = adapter.dlsiteFetch(lib.existingWorkId, true);
  const promiseB = adapter.dlsiteFetch(lib.existingWorkId, false, { signal: controllerB.signal });
  await gate;
  controllerB.abort();
  await assert.rejects(
    promiseB,
    (error: unknown) => error instanceof DOMException && error.name === "AbortError",
  );
  release();
  assert.equal((await promiseA).ok, true);
});

test("DLsite取得: 2回目はHTML cache hitでHTTPしない", async (t) => {
  const lib = makeSampleLibrary();
  const dir = makeTestDirectory("dlsite-bulk-html-cache");
  t.after(lib.cleanup);
  t.after(dir.cleanup);
  let httpCalls = 0;
  let coverCalls = 0;
  const coverBody = new Uint8Array(
    readFileSync(join(lib.root, "dlsite", "RJ900001_テスト作品", "cover.jpg")),
  );
  const adapter = dir.own(
    createRealAdapter({
      database: { kind: "memory" },
      dlsiteRequestConfig: FAST_DLSITE_REQUEST_CONFIG,
      dlsiteCache: { path: join(dir.path, "cache.sqlite") },
      dlsiteSchedulerDependencies: mockDlsiteTransport({
        html: () => {
          httpCalls += 1;
          return htmlResponse(SAMPLE_HTML);
        },
        cover: () => {
          coverCalls += 1;
          return jpegResponse(coverBody);
        },
      }),
    }),
  );
  await configureRoot(adapter, lib.root);
  await runScan(adapter);
  await fetchDlsiteOfWorks(adapter, [lib.existingWorkId]);
  await fetchDlsiteOfWorks(adapter, [lib.existingWorkId]);
  assert.equal(httpCalls, 1);
});

test("DLsite取得: 同一RJコードは同じ実行・別実行・adapter再オープン後もHTTPを1回に集約する", async (t) => {
  const lib = makeSampleLibrary();
  const dir = makeTestDirectory("dlsite-bulk-rj-dedup");
  t.after(lib.cleanup);
  t.after(dir.cleanup);
  const database = {
    kind: "files" as const,
    catalogPath: join(dir.path, "db", "catalog.sqlite"),
    userPath: join(dir.path, "db", "user.sqlite"),
  };
  const cachePath = join(dir.path, "db", "dlsite-cache.sqlite");
  const duplicateDir = join(lib.root, "dlsite", "RJ900002_複製");
  cpSync(join(lib.root, "dlsite", "RJ900002_既存メタ"), duplicateDir, { recursive: true });
  const duplicateMetaPath = join(duplicateDir, "mimimilli.json");
  const duplicateMeta = JSON.parse(readFileSync(duplicateMetaPath, "utf-8")) as { id: string };
  duplicateMeta.id = "22222222-2222-4222-8222-222222222222";
  writeFileSync(duplicateMetaPath, JSON.stringify(duplicateMeta, null, 2));

  let httpCalls = 0;
  const makeAdapter = () =>
    createRealAdapter({
      database,
      dlsiteRequestConfig: FAST_DLSITE_REQUEST_CONFIG,
      dlsiteCache: { path: cachePath },
      dlsiteSchedulerDependencies: mockDlsiteTransport({
        html: () => {
          httpCalls += 1;
          return htmlResponse(sampleWorkHtml("RJ900002", { cover: false }));
        },
      }),
    });

  const first = makeAdapter();
  await configureRoot(first, lib.root);
  await runScan(first);
  const duplicateId = "22222222-2222-4222-8222-222222222222";
  const ids = [lib.existingWorkId, duplicateId];
  assert.deepEqual(await fetchDlsiteOfWorks(first, ids), { fetched: 2, failed: 0, skipped: 0 });
  assert.equal(httpCalls, 1);
  await fetchDlsiteOfWorks(first, ids);
  assert.equal(httpCalls, 1);
  await first.close();

  const reopened = makeAdapter();
  await fetchDlsiteOfWorks(reopened, ids);
  assert.equal(httpCalls, 1);
  await reopened.close();
});

test("DLsiteカバー: キャッシュから各作品フォルダーへコピーし、catalog再登録後もHTTPしない", async (t) => {
  const lib = makeSampleLibrary();
  const dir = makeTestDirectory("dlsite-cover-reregister");
  t.after(lib.cleanup);
  t.after(dir.cleanup);
  const database = {
    kind: "files" as const,
    catalogPath: join(dir.path, "db", "catalog.sqlite"),
    userPath: join(dir.path, "db", "user.sqlite"),
  };
  const cachePath = join(dir.path, "db", "dlsite-cache.sqlite");
  const coverBody = new Uint8Array(
    readFileSync(join(lib.root, "dlsite", "RJ900001_テスト作品", "cover.jpg")),
  );
  let coverHttpCalls = 0;
  const makeAdapter = () =>
    createRealAdapter({
      database,
      dlsiteCache: { path: cachePath },
      dlsiteRequestConfig: FAST_DLSITE_REQUEST_CONFIG,
      dlsiteSchedulerDependencies: mockDlsiteTransport({
        html: (code) => htmlResponse(sampleWorkHtml(code, { cover: true })),
        cover: () => {
          coverHttpCalls += 1;
          return jpegResponse(coverBody);
        },
      }),
    });

  const first = makeAdapter();
  await configureRoot(first, lib.root);
  await runScan(first);
  const fetched = await fetchDlsiteForWork(first, lib.existingWorkId, "RJ900002");
  assert.equal(coverHttpCalls, 1);
  assert.ok(
    (await applyFetchedDlsite(first, lib.existingWorkId, fetched, { cover: true, url: true }))
      ?.snapshot,
  );
  const applied = await first.getWork(lib.existingWorkId);
  assert.ok(applied?.cover);
  assert.deepEqual(
    readFileSync(join(applied!.physicalPath, applied!.cover!.image)),
    Buffer.from(coverBody),
  );
  assert.equal(coverHttpCalls, 1);
  await first.close();

  rmSync(database.catalogPath);
  const reregistered = makeAdapter();
  await runScan(reregistered);
  assert.ok(
    (
      await applyFetchedDlsite(reregistered, lib.existingWorkId, fetched, {
        cover: true,
        url: true,
      })
    )?.snapshot,
  );
  assert.equal(coverHttpCalls, 1);
  await reregistered.close();
});

test("DLsite HTMLキャッシュ: fresh DBでmimimilli.jsonを削除して同じ作品を再登録してもHTTPせず、キャッシュのDLsite情報で登録される", async (t) => {
  const lib = makeSampleLibrary();
  const dir = makeTestDirectory("dlsite-html-reregister");
  t.after(lib.cleanup);
  t.after(dir.cleanup);
  const cachePath = join(dir.path, "dlsite-cache.sqlite");
  let htmlHttpCalls = 0;
  const makeAdapter = (database: { kind: "files"; catalogPath: string; userPath: string }) =>
    createRealAdapter({
      database,
      dlsiteRequestConfig: FAST_DLSITE_REQUEST_CONFIG,
      dlsiteCache: { path: cachePath },
      dlsiteSchedulerDependencies: mockDlsiteTransport({
        html: () => {
          htmlHttpCalls += 1;
          return htmlResponse(sampleWorkHtml("RJ900002", { cover: false }));
        },
      }),
    });
  const firstDb = {
    kind: "files" as const,
    catalogPath: join(dir.path, "first", "catalog.sqlite"),
    userPath: join(dir.path, "first", "user.sqlite"),
  };
  const first = makeAdapter(firstDb);
  await configureRoot(first, lib.root);
  await runScan(first);
  await fetchDlsiteOfWorks(first, [lib.existingWorkId]);
  assert.equal(htmlHttpCalls, 1);
  await first.close();

  rmSync(join(lib.root, "dlsite", "RJ900002_既存メタ", "mimimilli.json"));
  const secondDb = {
    kind: "files" as const,
    catalogPath: join(dir.path, "second", "catalog.sqlite"),
    userPath: join(dir.path, "second", "user.sqlite"),
  };
  const second = makeAdapter(secondDb);
  await configureRoot(second, lib.root);
  await runScan(second);
  const registration = await registerCandidates(
    second,
    (await listCandidates(second))
      .filter((candidate) => candidate.path.endsWith("RJ900002_既存メタ"))
      .map((candidate) => candidate.path),
    REGISTER_ALL,
  );
  const workIds = registration.registered.map((entry) => entry.workId);
  assert.equal(workIds.length, 1);
  const works = await Promise.all(workIds.map((id) => second.getWork(id)));
  const reregistered = works.find((work) => work?.physicalPath.endsWith("RJ900002_既存メタ"));
  assert.ok(reregistered);
  assert.equal(reregistered.title, "耳元ささやきの夜");
  assert.equal(reregistered.dlsite.status, "applied");
  assert.equal(reregistered.dlsite.rjCode, "RJ900002");
  assert.equal(htmlHttpCalls, 1);
  await second.close();
});

test("DLsite HTMLキャッシュ: 期限切れの再取得失敗はstaleへ戻さず、force失敗はokを保持する", async (t) => {
  const lib = makeSampleLibrary();
  const dir = makeTestDirectory("dlsite-cache-expired");
  t.after(lib.cleanup);
  t.after(dir.cleanup);
  let now = 1_000;
  let fail = false;
  const adapter = dir.own(
    createRealAdapter({
      database: { kind: "memory" },
      dlsiteRequestConfig: FAST_DLSITE_REQUEST_CONFIG,
      dlsiteCache: { path: join(dir.path, "cache.sqlite"), ttlsMs: { ok: 1 }, clock: () => now },
      dlsiteSchedulerDependencies: mockDlsiteTransport({
        html: () => {
          if (fail) throw new Error("transport failed");
          return htmlResponse(SAMPLE_HTML);
        },
      }),
    }),
  );
  await configureRoot(adapter, lib.root);
  await runScan(adapter);
  assert.equal((await adapter.dlsiteFetch(lib.existingWorkId)).ok, true);
  now += 2;
  fail = true;
  const expired = await adapter.dlsiteFetch(lib.existingWorkId);
  assert.deepEqual(expired.ok, false);
  if (!expired.ok) assert.equal(expired.kind, "error");

  // error TTL中は古いHTMLが通常取得には使われないが、DBからは消えていない。
  const sqlite = new Database(join(dir.path, "cache.sqlite"), { readonly: true });
  const row = sqlite
    .query("SELECT outcome, html_gzip FROM dlsite_html_snapshots WHERE product_code = ?")
    .get("RJ900002") as { outcome: string; html_gzip: Uint8Array } | null;
  sqlite.close();
  assert.equal(row?.outcome, "ok");
  assert.ok(gunzipSync(row!.html_gzip).toString("utf8").includes("耳元ささやきの夜"));

  // force失敗後は本文を保持するが通常取得もstaleを使わず再取得する。
  now = 1_000;
  assert.equal((await adapter.dlsiteFetch(lib.existingWorkId, true)).ok, false);
  assert.equal((await adapter.dlsiteFetch(lib.existingWorkId)).ok, false);
});

test("DLsite HTMLキャッシュ: forceはTTL内のokを使い、期限切れで失敗しても次回の通常取得は抑制される", async (t) => {
  const lib = makeSampleLibrary();
  const dir = makeTestDirectory("dlsite-force-failure-suppress");
  t.after(lib.cleanup);
  t.after(dir.cleanup);
  let calls = 0;
  let now = 1_000;
  let succeed = true;
  const adapter = dir.own(
    createRealAdapter({
      database: { kind: "memory" },
      dlsiteRequestConfig: FAST_DLSITE_REQUEST_CONFIG,
      dlsiteCache: { path: join(dir.path, "cache.sqlite"), ttlsMs: { ok: 10 }, clock: () => now },
      dlsiteSchedulerDependencies: mockDlsiteTransport({
        html: () => {
          calls += 1;
          if (succeed) return htmlResponse(SAMPLE_HTML);
          return htmlResponse("<html>error</html>", 500);
        },
      }),
    }),
  );
  await configureRoot(adapter, lib.root);
  await runScan(adapter);
  assert.equal((await adapter.dlsiteFetch(lib.existingWorkId)).ok, true);
  assert.equal(calls, 1);

  succeed = false;
  assert.equal((await adapter.dlsiteFetch(lib.existingWorkId, true)).ok, true);
  assert.equal(calls, 1);

  now = 1_000 + 11;
  const forced = await adapter.dlsiteFetch(lib.existingWorkId, true);
  assert.equal(forced.ok, false);
  assert.equal(calls, 2);

  // force失敗時は失敗を記録し、次の通常取得が即座に再度HTTPしないこと。
  const normal = await adapter.dlsiteFetch(lib.existingWorkId);
  assert.equal(normal.ok, false);
  if (!normal.ok) assert.equal(normal.kind, "error");
  assert.equal(calls, 2);
});

test("DLsite取得のlastAttemptAtはmimimilli.jsonへ保存しない", async (t) => {
  const lib = makeSampleLibrary();
  const dir = makeTestDirectory("dlsite-bulk-no-op-write");
  t.after(lib.cleanup);
  t.after(dir.cleanup);
  const adapter = dir.own(
    createRealAdapter({
      database: { kind: "memory" },
      dlsiteRequestConfig: FAST_DLSITE_REQUEST_CONFIG,
      dlsiteCache: { path: join(dir.path, "cache.sqlite") },
      dlsiteSchedulerDependencies: mockDlsiteTransport({
        html: () => htmlResponse(sampleWorkHtml("RJ900002", { cover: false })),
      }),
    }),
  );
  await configureRoot(adapter, lib.root);
  await runScan(adapter);
  await fetchDlsiteOfWorks(adapter, [lib.existingWorkId]);
  const before = await adapter.getWork(lib.existingWorkId);
  const metaPath = join(before!.physicalPath, "mimimilli.json");
  const bytesBefore = readFileSync(metaPath);

  await fetchDlsiteOfWorks(adapter, [lib.existingWorkId]);
  const after = await adapter.getWork(lib.existingWorkId);
  assert.deepEqual(readFileSync(metaPath), bytesBefore);
  assert.equal(after!.dlsite.lastAttemptAt, before!.dlsite.lastAttemptAt);
});

test("DLsiteカバー: 先取りしたカバーを2作品へ同時適用しても、適用でHTTPせず両方にファイルができる", async (t) => {
  const lib = makeSampleLibrary();
  const dir = makeTestDirectory("dlsite-cover-concurrent-two-works");
  t.after(lib.cleanup);
  t.after(dir.cleanup);
  let coverCalls = 0;
  const coverBody = new Uint8Array(
    readFileSync(join(lib.root, "dlsite", "RJ900001_テスト作品", "cover.jpg")),
  );
  const adapter = dir.own(
    createRealAdapter({
      database: { kind: "memory" },
      dlsiteRequestConfig: FAST_DLSITE_REQUEST_CONFIG,
      dlsiteCache: { path: join(dir.path, "cache.sqlite") },
      dlsiteSchedulerDependencies: mockDlsiteTransport({
        html: (code) => htmlResponse(sampleWorkHtml(code, { cover: true })),
        cover: () => {
          coverCalls += 1;
          return jpegResponse(coverBody);
        },
      }),
    }),
  );
  await configureRoot(adapter, lib.root);
  await runScan(adapter);
  const workAId = lib.existingWorkId;
  const registration = await registerCandidates(
    adapter,
    (await listCandidates(adapter)).map((candidate) => candidate.path),
    REGISTER_ALL,
  );
  const registeredWorkBId = registration.registered[0]?.workId;
  assert.ok(registeredWorkBId);
  const workBId = registeredWorkBId;
  const fetchedA = await fetchDlsiteForWork(adapter, workAId, "RJ900002");
  const fetchedB = await fetchDlsiteForWork(adapter, workBId, "RJ900001");
  const coverCallsBeforeApply = coverCalls;
  assert.ok(coverCallsBeforeApply > 0);
  const [okA, okB] = await Promise.all([
    applyFetchedDlsite(adapter, workAId, fetchedA, { cover: true, url: true }),
    applyFetchedDlsite(adapter, workBId, fetchedB, { cover: true, url: true }),
  ]);
  assert.ok(okA?.snapshot);
  assert.ok(okB?.snapshot);
  assert.equal(coverCalls, coverCallsBeforeApply);
  const workA = await adapter.getWork(workAId);
  const workB = await adapter.getWork(workBId);
  assert.ok(workA?.cover);
  assert.ok(workB?.cover);
  assert.deepEqual(
    readFileSync(join(workA!.physicalPath, workA!.cover!.image)),
    Buffer.from(coverBody),
  );
  assert.deepEqual(
    readFileSync(join(workB!.physicalPath, workB!.cover!.image)),
    Buffer.from(coverBody),
  );
});

test("DLsiteカバーURL: HTTPSの許可画像ホスト以外を拒否する", () => {
  assert.equal(
    normalizeDlsiteCoverUrl("https://img.dlsite.jp/modpub/images2/work/a.jpg"),
    "https://img.dlsite.jp/modpub/images2/work/a.jpg",
  );
  assert.throws(() => normalizeDlsiteCoverUrl("http://img.dlsite.jp/a.jpg"));
  assert.throws(() => normalizeDlsiteCoverUrl("https://example.test/a.jpg"));
  assert.throws(() => normalizeDlsiteCoverUrl("https://img.dlsite.jp:444/a.jpg"));
});

test("DLsiteカバー: 許可外Locationへはリダイレクト先をfetchしない", async () => {
  let calls = 0;
  await assert.rejects(
    fetchDlsiteCover("https://img.dlsite.jp/a.jpg", async () => {
      calls += 1;
      return new Response(null, {
        status: 302,
        headers: { location: "https://example.test/x.jpg" },
      });
    }),
  );
  assert.equal(calls, 1);
});

test("DLsite HTTP body: Content-Lengthなしのchunked HTMLとcoverは上限超過時にcancelする", async () => {
  for (const target of ["html", "cover"] as const) {
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(32));
      },
      cancel() {
        cancelled = true;
      },
    });
    const response = new Response(body, { status: 200, headers: { "content-type": "text/html" } });
    if (target === "html") {
      await assert.rejects(() => fetchDlsiteHtml("RJ900002", async () => response, 8, 64));
    } else {
      await assert.rejects(() =>
        fetchDlsiteCover("https://img.dlsite.jp/a.jpg", async () => response, 8),
      );
    }
    assert.equal(cancelled, true);
  }
});

test("DLsite HTML: Content-Lengthがtransfer上限を超える場合は本文読込前にcancelする", async () => {
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({
    cancel() {
      cancelled = true;
    },
  });
  const response = new Response(body, {
    status: 200,
    headers: { "content-type": "text/html", "content-length": "32" },
  });
  await assert.rejects(() => fetchDlsiteHtml("RJ900002", async () => response, 8, 64));
  assert.equal(cancelled, true);
});

test("DLsite HTML: Content-Lengthが宣言値どおり転送上限以内でも、展開後の読込量がtransferMaxを超えexpandedMax以内なら成功する", async () => {
  // gzip応答は展開後サイズが転送(圧縮)サイズより大きくなるのが正常。Content-Lengthが検証済みなら
  // 展開後の読込量はexpandedMaxまで許容する。
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(48));
      controller.close();
    },
  });
  const response = new Response(body, {
    status: 200,
    headers: { "content-type": "text/html", "content-length": "16" },
  });
  const result = await fetchDlsiteHtml("RJ900002", async () => response, 32, 128);
  assert.equal(result.body.length, 48);
  assert.equal(result.transferSize, 16);
});

test("DLsite HTML: Content-Lengthが過小申告で展開後の読込量がexpandedMaxを超える場合は打ち切る", async () => {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(48));
      controller.close();
    },
  });
  const response = new Response(body, {
    status: 200,
    headers: { "content-type": "text/html", "content-length": "16" },
  });
  await assert.rejects(
    () => fetchDlsiteHtml("RJ900002", async () => response, 32, 40),
    (error: unknown) => error instanceof Error && error.message.includes("展開サイズ"),
  );
});

test("DLsite HTML: Content-Lengthが無い場合は実読込量がtransferMaxを超えた時点で打ち切る", async () => {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(48));
      controller.close();
    },
  });
  const response = new Response(body, { status: 200, headers: { "content-type": "text/html" } });
  await assert.rejects(
    () => fetchDlsiteHtml("RJ900002", async () => response, 32, 128),
    (error: unknown) => error instanceof Error && error.message.includes("転送サイズ"),
  );
});

test("DLsite apply: カバーはキャッシュから読み、適用でHTTPしない", async (t) => {
  const lib = makeSampleLibrary();
  const dir = makeTestDirectory("dlsite-apply-cover-cache");
  t.after(lib.cleanup);
  t.after(dir.cleanup);
  let coverCalls = 0;
  const coverBody = new Uint8Array(
    readFileSync(join(lib.root, "dlsite", "RJ900001_テスト作品", "cover.jpg")),
  );
  const adapter = dir.own(
    createRealAdapter({
      database: { kind: "memory" },
      dlsiteRequestConfig: FAST_DLSITE_REQUEST_CONFIG,
      dlsiteCache: { path: join(dir.path, "cache.sqlite") },
      dlsiteSchedulerDependencies: mockDlsiteTransport({
        html: (code) => htmlResponse(sampleWorkHtml(code, { cover: true })),
        cover: () => {
          coverCalls += 1;
          return jpegResponse(coverBody);
        },
      }),
    }),
  );
  await configureRoot(adapter, lib.root);
  await runScan(adapter);
  const fetched = await fetchDlsiteForWork(adapter, lib.existingWorkId, "RJ900002");
  assert.equal(coverCalls, 1);
  const ok = await applyFetchedDlsite(adapter, lib.existingWorkId, fetched, {
    cover: true,
    url: true,
  });
  assert.ok(ok);
  assert.equal(coverCalls, 1);
});

test("DLsite取得はカバーをキャッシュへ先取りし、作品フォルダーへは適用しない", async (t) => {
  const lib = makeSampleLibrary();
  const dir = makeTestDirectory("dlsite-bulk-cover-cache");
  t.after(lib.cleanup);
  t.after(dir.cleanup);
  let coverCalls = 0;
  const coverBody = new Uint8Array(
    readFileSync(join(lib.root, "dlsite", "RJ900001_テスト作品", "cover.jpg")),
  );
  const adapter = dir.own(
    createRealAdapter({
      database: { kind: "memory" },
      dlsiteRequestConfig: FAST_DLSITE_REQUEST_CONFIG,
      dlsiteCache: { path: join(dir.path, "cache.sqlite") },
      dlsiteSchedulerDependencies: mockDlsiteTransport({
        html: () => htmlResponse(SAMPLE_HTML),
        cover: () => {
          coverCalls += 1;
          return jpegResponse(coverBody);
        },
      }),
    }),
  );
  await configureRoot(adapter, lib.root);
  await runScan(adapter);
  const result = await fetchDlsiteOfWorks(adapter, [lib.existingWorkId]);
  assert.deepEqual(result, { fetched: 1, failed: 0, skipped: 0 });
  assert.equal(coverCalls, 1);
  assert.equal(
    existsSync(join((await adapter.getWork(lib.existingWorkId))!.physicalPath, "dlsite_cover.jpg")),
    false,
  );
  await adapter.fetchDlsiteProduct("RJ900002", { force: true });
  assert.equal(coverCalls, 2);
});

test("DLsite取得はカバー失敗に依存せず、mimimilli.jsonを変更しない", async (t) => {
  const lib = makeSampleLibrary();
  const dir = makeTestDirectory("dlsite-bulk-cover-failure");
  t.after(lib.cleanup);
  t.after(dir.cleanup);
  let coverCalls = 0;
  const adapter = dir.own(
    createRealAdapter({
      database: { kind: "memory" },
      dlsiteRequestConfig: FAST_DLSITE_REQUEST_CONFIG,
      dlsiteCache: { path: join(dir.path, "cache.sqlite") },
      dlsiteSchedulerDependencies: mockDlsiteTransport({
        html: (code) =>
          htmlResponse(sampleWorkHtml(code, { title: `取得済み ${code}`, genres: ["テスト"] })),
        cover: () => {
          coverCalls += 1;
          return Promise.reject(new Error("カバー取得失敗"));
        },
      }),
    }),
  );
  await configureRoot(adapter, lib.root);
  await runScan(adapter);
  await registerCandidates(
    adapter,
    (await listCandidates(adapter)).map((candidate) => candidate.path),
    REGISTER_ALL,
  );
  const metaPath = join(
    (await adapter.getWork(lib.existingWorkId))!.physicalPath,
    "mimimilli.json",
  );
  const bytesBefore = readFileSync(metaPath);

  const result = await fetchDlsiteOfWorks(adapter, undefined);

  assert.deepEqual(result, { fetched: 2, failed: 0, skipped: 0 });
  assert.equal(coverCalls, 2);
  assert.deepEqual(readFileSync(metaPath), bytesBefore);
});

test("DLsite取得はmimimilli.json書込み権限に依存しない", async (t) => {
  const lib = makeSampleLibrary();
  const dir = makeTestDirectory("dlsite-bulk-meta-write-failure");
  t.after(lib.cleanup);
  t.after(dir.cleanup);
  const coverBody = new Uint8Array(
    readFileSync(join(lib.root, "dlsite", "RJ900001_テスト作品", "cover.jpg")),
  );
  const adapter = dir.own(
    createRealAdapter({
      database: { kind: "memory" },
      dlsiteRequestConfig: FAST_DLSITE_REQUEST_CONFIG,
      dlsiteCache: { path: join(dir.path, "cache.sqlite") },
      dlsiteSchedulerDependencies: mockDlsiteTransport({
        html: (code) =>
          htmlResponse(sampleWorkHtml(code, { title: `取得済み ${code}`, genres: ["テスト"] })),
        cover: (url) => {
          if (url.includes("RJ900002")) return Promise.reject(new Error("カバー取得失敗"));
          return jpegResponse(coverBody);
        },
      }),
    }),
  );
  await configureRoot(adapter, lib.root);
  await runScan(adapter);
  await registerCandidates(
    adapter,
    (await listCandidates(adapter)).map((candidate) => candidate.path),
    REGISTER_ALL,
  );

  const failedMetaPath = join(lib.root, "dlsite", "RJ900002_既存メタ", "mimimilli.json");
  chmodSync(failedMetaPath, 0o444);

  const result = await fetchDlsiteOfWorks(adapter, undefined);

  assert.deepEqual(result, { fetched: 2, failed: 0, skipped: 0 });
});

test("取得の打ち切り後の再取得はcache結果を使い、mimimilli.jsonを変更しない", async (t) => {
  const lib = makeSampleLibrary();
  const dir = makeTestDirectory("dlsite-bulk-cancel-resume");
  t.after(lib.cleanup);
  t.after(dir.cleanup);
  const duplicateDir = join(lib.root, "dlsite", "RJ900002_複製");
  cpSync(join(lib.root, "dlsite", "RJ900002_既存メタ"), duplicateDir, { recursive: true });
  const duplicateMetaPath = join(duplicateDir, "mimimilli.json");
  const duplicateMeta = JSON.parse(readFileSync(duplicateMetaPath, "utf-8")) as { id: string };
  duplicateMeta.id = "22222222-2222-4222-8222-222222222222";
  writeFileSync(duplicateMetaPath, JSON.stringify(duplicateMeta, null, 2));

  let httpCalls = 0;
  const controller = new AbortController();
  const adapter = dir.own(
    createRealAdapter({
      database: { kind: "memory" },
      dlsiteRequestConfig: FAST_DLSITE_REQUEST_CONFIG,
      dlsiteCache: { path: join(dir.path, "dlsite-cache.sqlite") },
      dlsiteSchedulerDependencies: mockDlsiteTransport({
        html: () => {
          httpCalls += 1;
          return htmlResponse(sampleWorkHtml("RJ900002", { cover: false }));
        },
      }),
    }),
  );
  await configureRoot(adapter, lib.root);
  await runScan(adapter);
  const duplicateId = "22222222-2222-4222-8222-222222222222";
  const ids = [lib.existingWorkId, duplicateId];

  assert.equal((await adapter.fetchDlsiteProduct("RJ900002", { force: false })).state, "fetched");
  assert.equal(httpCalls, 1);
  controller.abort();
  await assert.rejects(
    adapter.fetchDlsiteProduct("RJ900003", { force: false, signal: controller.signal }),
  );
  assert.equal(httpCalls, 1);
  const interrupted = await Promise.all(ids.map((id) => adapter.getWork(id)));
  assert.ok(interrupted.every((work) => work?.dlsite.status === "none"));

  const resumed = await fetchDlsiteOfWorks(adapter, ids);
  assert.deepEqual(resumed, { fetched: 2, failed: 0, skipped: 0 });
  assert.equal(httpCalls, 1);
  const completed = await Promise.all(ids.map((id) => adapter.getWork(id)));
  assert.ok(completed.every((work) => work?.dlsite.status === "none"));
});

test("dlsiteFetch: request signalがscheduler.fetchまで伝播する", async (t) => {
  const lib = makeSampleLibrary();
  const dir = makeTestDirectory("dlsite-signal-propagation");
  t.after(lib.cleanup);
  t.after(dir.cleanup);
  let receivedSignal: AbortSignal | null | undefined;
  const adapter = dir.own(
    createRealAdapter({
      database: { kind: "memory" },
      dlsiteCache: { path: join(dir.path, "cache.sqlite") },
      dlsiteRequestConfig: FAST_DLSITE_REQUEST_CONFIG,
      dlsiteSchedulerDependencies: mockDlsiteTransport({
        html: (code, _url, init) => {
          receivedSignal = init?.signal;
          return htmlResponse(sampleWorkHtml(code));
        },
      }),
    }),
  );
  await configureRoot(adapter, lib.root);
  await runScan(adapter);
  const controller = new AbortController();
  const result = await adapter.dlsiteFetch(lib.existingWorkId, false, {
    signal: controller.signal,
  });
  assert.equal(result.ok, true);
  assert.ok(receivedSignal);
  assert.equal(receivedSignal.aborted, false);
  controller.abort();
  assert.equal(receivedSignal.aborted, true);
});

test("dlsiteFetch: abortでDLsite HTTP取得が中断される", async (t) => {
  const lib = makeSampleLibrary();
  const dir = makeTestDirectory("dlsite-signal-abort");
  t.after(lib.cleanup);
  t.after(dir.cleanup);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  let transportCalls = 0;
  let transportReady!: () => void;
  const started = new Promise<void>((resolve) => (transportReady = resolve));
  const adapter = dir.own(
    createRealAdapter({
      database: { kind: "memory" },
      dlsiteCache: { path: join(dir.path, "cache.sqlite") },
      dlsiteRequestConfig: FAST_DLSITE_REQUEST_CONFIG,
      dlsiteSchedulerDependencies: mockDlsiteTransport({
        html: async (_code, _url, init) => {
          transportCalls += 1;
          transportReady();
          await new Promise<void>((resolve, reject) => {
            const signal = init?.signal;
            if (signal?.aborted) {
              reject(new DOMException("DLsiteリクエストはキャンセルされました", "AbortError"));
              return;
            }
            const onAbort = () =>
              reject(new DOMException("DLsiteリクエストはキャンセルされました", "AbortError"));
            if (signal) signal.addEventListener("abort", onAbort, { once: true });
            gate.then(() => {
              if (signal) signal.removeEventListener("abort", onAbort);
              resolve();
            });
          });
          return htmlResponse(SAMPLE_HTML);
        },
      }),
    }),
  );
  await configureRoot(adapter, lib.root);
  await runScan(adapter);
  const controller = new AbortController();
  const pending = adapter.dlsiteFetch(lib.existingWorkId, false, { signal: controller.signal });
  await started;
  assert.equal(transportCalls, 1);
  controller.abort();
  await assert.rejects(
    pending,
    (error: unknown) => error instanceof DOMException && error.name === "AbortError",
  );
  release();
});

test("DLsite適用後は作品のdlsite.statusがappliedになる", async (t) => {
  const lib = makeSampleLibrary();
  t.after(lib.cleanup);
  const adapter = lib.own(
    createTestRealAdapter({
      database: { kind: "memory" },
      dlsiteRequestConfig: FAST_DLSITE_REQUEST_CONFIG,
      dlsiteSchedulerDependencies: mockDlsiteTransport({
        html: (code) =>
          htmlResponse(sampleWorkHtml(code, { title: "適用タイトル", genres: ["耳かき"] })),
      }),
    }),
  );
  await configureRoot(adapter, lib.root);
  await runScan(adapter);
  const work = await adapter.getWork(lib.existingWorkId);
  assert.equal(work?.dlsite.status, "none");
  const fetched = await fetchDlsiteForWork(adapter, lib.existingWorkId, "RJ900002");
  const ok = await applyFetchedDlsite(adapter, lib.existingWorkId, fetched, {
    title: true,
    tags: nts(["genre/耳かき"]),
    url: true,
  });
  assert.ok(ok);
  assert.equal((await adapter.getWork(lib.existingWorkId))?.dlsite.status, "applied");
});

test("DLsiteの取得失敗は作品のdlsiteに取得失敗として残る", async (t) => {
  const lib = makeSampleLibrary();
  const dir = makeTestDirectory("dlsite-fetch-failed-state");
  t.after(lib.cleanup);
  t.after(dir.cleanup);
  const adapter = dir.own(
    createRealAdapter({
      database: { kind: "memory" },
      dlsiteCache: { path: join(dir.path, "cache.sqlite") },
      dlsiteRequestConfig: FAST_DLSITE_REQUEST_CONFIG,
      dlsiteSchedulerDependencies: mockDlsiteTransport({
        html: () => htmlResponse("<html>404</html>", 404),
      }),
    }),
  );
  await configureRoot(adapter, lib.root);
  await runScan(adapter);
  const before = await adapter.getWork(lib.existingWorkId);
  assert.equal(isDlsiteFetchFailed(before!.dlsite), false);
  await fetchDlsiteOfWorks(adapter, [lib.existingWorkId]);
  const after = await adapter.getWork(lib.existingWorkId);
  assert.equal(isDlsiteFetchFailed(after!.dlsite), true);
});

test("DLsiteのパース失敗は作品のdlsiteにパース失敗として残る", async (t) => {
  const lib = makeSampleLibrary();
  const dir = makeTestDirectory("dlsite-parse-failed-state");
  t.after(lib.cleanup);
  t.after(dir.cleanup);
  const adapter = dir.own(
    createRealAdapter({
      database: { kind: "memory" },
      dlsiteCache: { path: join(dir.path, "cache.sqlite") },
      dlsiteRequestConfig: FAST_DLSITE_REQUEST_CONFIG,
      dlsiteSchedulerDependencies: mockDlsiteTransport({
        html: () => htmlResponse("<html></html>"),
      }),
    }),
  );
  await configureRoot(adapter, lib.root);
  await runScan(adapter);
  await fetchDlsiteOfWorks(adapter, [lib.existingWorkId]);
  const work = await adapter.getWork(lib.existingWorkId);
  assert.equal(isDlsiteParseFailed(work!.dlsite), true);
  assert.equal(isDlsiteFetchFailed(work!.dlsite), false);
});
