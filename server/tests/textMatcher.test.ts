import assert from "node:assert/strict";
import { test } from "node:test";
import type { WorkSummary } from "@mimimilli/shared";
import { normalizeRjCode, textMatcher } from "../src/core/worksQuery.ts";

const work = {
  title: "作品",
  tags: [],
  dlsite: { rjCode: "RJ123456" },
} as unknown as WorkSummary;

test("normalizeRjCode: 全角の語も半角の作品コードと同じキーになる", () => {
  assert.equal(normalizeRjCode("ＲＪ１２３４５６"), "123456");
  assert.equal(normalizeRjCode(" rj123456 "), "123456");
});

test("textMatcher: 全角の語でも作品コードに当たる", () => {
  assert.equal(textMatcher("ＲＪ１２３４５６")(work), true);
  assert.equal(textMatcher("ＲＪ９９９９９９")(work), false);
});
