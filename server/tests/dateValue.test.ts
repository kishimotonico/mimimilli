import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { isIsoDate, isYearValue } from "@mimimilli/shared";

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
