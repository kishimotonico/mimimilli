import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { isIsoDate, isYearValue, normalizeTag, normalizeTagPath } from "@mimimilli/shared";

test("normalizeTagPath: 最初の段は trim して小文字、後ろの段は先頭だけ trim して末尾の空白と大文字小文字を残す", () => {
  assert.equal(normalizeTagPath(" CV "), "cv");
  assert.equal(normalizeTagPath(" CV / Aa/Bb "), "cv/Aa/Bb ");
  assert.equal(normalizeTagPath("aa/bb "), "aa/bb ");
  assert.equal(normalizeTagPath("aa/b b/c"), "aa/b b/c");
});

test("normalizeTagPath: 先頭が / のパス・空の段・最後の段が * は弾く", () => {
  for (const path of [
    "",
    " ",
    "/*",
    "/aa",
    "/aa/*",
    "aa/",
    "aa//bb",
    "aa/*",
    "*",
    "aa/bb/*",
    "aa/ ",
  ]) {
    assert.equal(normalizeTagPath(path), null, JSON.stringify(path));
  }
  assert.equal(normalizeTagPath("a*b"), "a*b");
  assert.equal(normalizeTagPath("aa/★*"), "aa/★*");
});

test("normalizeTag: 最後の段がちょうど * のタグは正規化できず、段の一部の * はふつうのタグ", () => {
  assert.equal(normalizeTag("cv/*"), null);
  assert.equal(normalizeTag("*"), null);
  assert.equal(normalizeTag("cv/ * "), null);
  assert.equal(normalizeTag("★*"), "★*");
  assert.equal(normalizeTag("a*b"), "a*b");
  assert.equal(normalizeTag("cv/a*"), "cv/a*");
});

test("dateValue: 年は 1970〜9998、日付は実在する YYYY-MM-DD", () => {
  assert.ok(isYearValue("1970") && isYearValue("9998"));
  assert.ok(!isYearValue("1969") && !isYearValue("9999") && !isYearValue("202"));
  assert.ok(isIsoDate("2024-02-29") && isIsoDate("9998-12-31"));
  assert.ok(!isIsoDate("2023-02-29") && !isIsoDate("2024-13-01") && !isIsoDate("2024-1-01"));
  assert.ok(!isIsoDate("1969-12-31") && !isIsoDate("9999-01-01"));
});

test("dateValue は shared のほかのモジュールを import しない", () => {
  const source = readFileSync(new URL("../../shared/src/dateValue.ts", import.meta.url), "utf8");
  assert.doesNotMatch(source, /^\s*(import|export .* from)\b/m);
});
