import assert from "node:assert/strict";
import { test } from "node:test";
import {
  normalizeTag,
  normalizeTagPath,
  tagSchema,
  TAG_UNREGISTERABLE_MESSAGE,
} from "@mimimilli/shared";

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

test("tagSchema: 空と、正規化できない入力で文言を分ける", () => {
  assert.equal(tagSchema.safeParse(" ").error?.issues[0]?.message, "空になるタグは登録できません");
  assert.equal(tagSchema.safeParse("cv/*").error?.issues[0]?.message, TAG_UNREGISTERABLE_MESSAGE);
});
