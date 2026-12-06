// DLsite の純関数（HTML の解析・年齢指定の正規化・コード検出・URL・タグのマージ）。DB もファイルも要らない。
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  detectRjCode,
  dlsiteStateUpdateBodySchema,
  dlsiteInfoTags,
  normalizeDlsiteAgeRating,
  type DlsiteWorkInfo,
  mergeAppliedDlsiteTags,
} from "@mimimilli/shared";
import {
  dlsiteWorkUrl,
  listDlsiteMissingFields,
  normalizeDlsiteCoverUrl,
  parseDlsiteHtml,
} from "../../src/adapters/real/dlsite.ts";
import { SAMPLE_HTML } from "../helpers/dlsiteSampleHtml.ts";
import { nts } from "../helpers/tag.ts";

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

test("DLsiteカバーURL: HTTPSの許可画像ホスト以外を拒否する", () => {
  assert.equal(
    normalizeDlsiteCoverUrl("https://img.dlsite.jp/modpub/images2/work/a.jpg"),
    "https://img.dlsite.jp/modpub/images2/work/a.jpg",
  );
  assert.throws(() => normalizeDlsiteCoverUrl("http://img.dlsite.jp/a.jpg"));
  assert.throws(() => normalizeDlsiteCoverUrl("https://example.test/a.jpg"));
  assert.throws(() => normalizeDlsiteCoverUrl("https://img.dlsite.jp:444/a.jpg"));
});
