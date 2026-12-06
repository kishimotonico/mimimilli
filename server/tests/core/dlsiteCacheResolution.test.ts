import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveDlsiteCacheHead } from "../../src/core/dlsiteCacheResolution.ts";

const NOW = 1_000_000;
const failure = (expiresAt: number) =>
  ({ kind: "failure", outcome: "error", attemptedAt: NOW - 10, expiresAt }) as const;
const snapshot = (expiresAt: number) =>
  ({ kind: "html", outcome: "ok", fetchedAt: NOW - 10, expiresAt }) as const;

test("期限内の失敗の記録は、期限内の snapshot より先に返る", () => {
  assert.deepEqual(
    resolveDlsiteCacheHead({ failure: failure(NOW + 1), snapshot: snapshot(NOW + 1) }, NOW),
    failure(NOW + 1),
  );
});

test("失敗の記録の期限は expiresAt <= now で切れ、snapshot へ移る", () => {
  assert.deepEqual(
    resolveDlsiteCacheHead({ failure: failure(NOW), snapshot: snapshot(NOW + 1) }, NOW),
    snapshot(NOW + 1),
  );
});

test("snapshot が無ければ not_cached の miss", () => {
  assert.deepEqual(resolveDlsiteCacheHead({ failure: null, snapshot: null }, NOW), {
    kind: "miss",
    reason: "not_cached",
  });
  assert.deepEqual(resolveDlsiteCacheHead({ failure: failure(NOW), snapshot: null }, NOW), {
    kind: "miss",
    reason: "not_cached",
  });
});

test("snapshot の期限は expiresAt <= now で切れ、ttl_expired の miss になる", () => {
  assert.deepEqual(resolveDlsiteCacheHead({ failure: null, snapshot: snapshot(NOW) }, NOW), {
    kind: "miss",
    reason: "ttl_expired",
  });
  assert.deepEqual(
    resolveDlsiteCacheHead({ failure: null, snapshot: snapshot(NOW + 1) }, NOW),
    snapshot(NOW + 1),
  );
});
