import assert from "node:assert/strict";
import { test } from "node:test";
import { localDayStartUtc } from "../../src/core/localDay.ts";
import { resolveServerTimeZone } from "../../src/lib/timeZone.ts";

const start = (date: string, zone: string): string =>
  new Date(localDayStartUtc(date, zone)).toISOString();

test("localDayStartUtc: 通常の日は壁時計の 0:00 の UTC", () => {
  assert.equal(start("2024-01-01", "Asia/Tokyo"), "2023-12-31T15:00:00.000Z");
  assert.equal(start("2024-01-01", "UTC"), "2024-01-01T00:00:00.000Z");
  assert.equal(start("2024-01-15", "America/New_York"), "2024-01-15T05:00:00.000Z");
  assert.equal(start("2024-01-15", "Europe/London"), "2024-01-15T00:00:00.000Z");
  assert.equal(start("2024-01-15", "America/Santiago"), "2024-01-15T03:00:00.000Z");
  assert.equal(start("2024-01-15", "America/Havana"), "2024-01-15T05:00:00.000Z");
});

test("localDayStartUtc: 夏時間の切り替えの前後（2時に切り替わる地域）", () => {
  assert.equal(start("2024-03-10", "America/New_York"), "2024-03-10T05:00:00.000Z");
  assert.equal(start("2024-03-11", "America/New_York"), "2024-03-11T04:00:00.000Z");
  assert.equal(start("2024-11-03", "America/New_York"), "2024-11-03T04:00:00.000Z");
  assert.equal(start("2024-11-04", "America/New_York"), "2024-11-04T05:00:00.000Z");
  assert.equal(start("2024-03-31", "Europe/London"), "2024-03-31T00:00:00.000Z");
  assert.equal(start("2024-04-01", "Europe/London"), "2024-03-31T23:00:00.000Z");
  assert.equal(start("2024-10-27", "Europe/London"), "2024-10-26T23:00:00.000Z");
  assert.equal(start("2024-10-28", "Europe/London"), "2024-10-28T00:00:00.000Z");
});

test("localDayStartUtc: 0:00 が無い日は遅いほう（切り替えの瞬間）", () => {
  assert.equal(start("2024-09-08", "America/Santiago"), "2024-09-08T04:00:00.000Z");
  assert.equal(start("2024-03-10", "America/Havana"), "2024-03-10T05:00:00.000Z");
  assert.equal(start("2024-09-09", "America/Santiago"), "2024-09-09T03:00:00.000Z");
  assert.equal(start("2024-03-11", "America/Havana"), "2024-03-11T04:00:00.000Z");
});

test("localDayStartUtc: 0:00 が2回ある日は早いほう", () => {
  assert.equal(start("2024-11-03", "America/Havana"), "2024-11-03T04:00:00.000Z");
  assert.equal(start("2024-04-06", "America/Santiago"), "2024-04-06T03:00:00.000Z");
  assert.equal(start("2024-04-07", "America/Santiago"), "2024-04-07T04:00:00.000Z");
});

test("resolveServerTimeZone: 名前が取れないとき・ICU が知らない名前のときは UTC にして警告を1回だけ出す", () => {
  for (const name of [undefined, "", "Not/AZone"]) {
    const warnings: string[] = [];
    assert.equal(
      resolveServerTimeZone(
        (message) => warnings.push(message),
        () => name,
      ),
      "UTC",
    );
    assert.equal(warnings.length, 1);
  }
  const warnings: string[] = [];
  assert.equal(
    resolveServerTimeZone(
      (message) => warnings.push(message),
      () => "Asia/Tokyo",
    ),
    "Asia/Tokyo",
  );
  assert.deepEqual(warnings, []);
});

test("localDayStartUtc: UTC より東のゾーンでも、0:00 が2回ある日は早いほう・無い日は遅いほう", () => {
  assert.equal(start("2021-10-29", "Asia/Amman"), "2021-10-28T21:00:00.000Z");
  assert.equal(start("2021-03-28", "Asia/Beirut"), "2021-03-27T22:00:00.000Z");
  assert.equal(start("2021-03-29", "Asia/Beirut"), "2021-03-28T21:00:00.000Z");
});
