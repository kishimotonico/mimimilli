import assert from "node:assert/strict";
import { test } from "node:test";
import {
  groupPredicate,
  normalizeGroupValue,
  type Condition,
  type GroupBy,
  type WorkSummary,
} from "@mimimilli/shared";
import { createMatcher } from "../../src/core/condition.ts";
import { makeWorkSummary } from "../helpers/workTestUtils.ts";

const NOW = Date.parse("2026-06-15T12:00:00.000Z");

test("グループの値の検証・述語は1か所の規則で決まる", () => {
  const cv: GroupBy = { kind: "prefix", prefix: "cv" };
  assert.equal(normalizeGroupValue(cv, " 水瀬 "), "水瀬");
  assert.equal(normalizeGroupValue(cv, "  "), null);
  assert.equal(normalizeGroupValue({ kind: "tag" }, "CV/水瀬"), "cv/水瀬");
  assert.equal(normalizeGroupValue({ kind: "tag" }, "@year/2025"), null);
  assert.equal(normalizeGroupValue({ kind: "addedYear" }, "2025"), "2025");
  for (const year of ["25", "20255", "２０２５", "abcd", ""]) {
    assert.equal(normalizeGroupValue({ kind: "addedYear" }, year), null, year);
  }
  assert.deepEqual(groupPredicate(cv, "水瀬"), { type: "tag", tag: "cv/水瀬" });
  assert.deepEqual(groupPredicate({ kind: "addedYear" }, "2025"), {
    type: "addedYear",
    year: "2025",
  });
});

test("createMatcher は長さ不明・未再生・基準時刻ちょうどを意味表どおりに扱う", () => {
  const ctx = { now: NOW, timeZone: "UTC" };
  const matches = (condition: Condition, work: WorkSummary) => createMatcher(condition, ctx)(work);
  const unknown = makeWorkSummary({ totalDurationSec: null, lastPlayedAt: null });
  const edge = makeWorkSummary({
    totalDurationSec: 3600,
    lastPlayedAt: new Date(NOW - 7 * 86_400_000).toISOString(),
    addedAt: new Date(NOW - 30 * 86_400_000).toISOString(),
  });
  const lte: Condition = { type: "duration", op: "lte", sec: 3600 };
  assert.equal(matches(lte, unknown), false);
  assert.equal(matches({ type: "not", child: lte }, unknown), true);
  assert.equal(matches(lte, edge), true);
  assert.equal(matches({ type: "played" }, unknown), false);
  assert.equal(matches({ type: "played", op: "within", days: 7 }, edge), true);
  assert.equal(matches({ type: "played", op: "within", days: 7 }, unknown), false);
  assert.equal(matches({ type: "played", op: "before", days: 7 }, edge), false);
  assert.equal(matches({ type: "played", op: "before", days: 7 }, unknown), false);
  assert.equal(matches({ type: "added", op: "within", days: 30 }, edge), true);
  assert.equal(matches({ type: "added", op: "within", days: 29 }, edge), false);
  assert.equal(matches({ type: "added", op: "before", days: 29 }, edge), true);
  assert.equal(matches({ type: "or", children: [] }, edge), false);
  assert.equal(matches({ type: "and", children: [] }, edge), true);
});
