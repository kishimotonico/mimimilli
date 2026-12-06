import assert from "node:assert/strict";
import { test } from "node:test";
import type { DlsiteFetchResult, DlsiteWorkInfo } from "@mimimilli/shared";
import {
  dlsiteForceRefetches,
  resolveDlsiteCacheHead,
  type DlsiteProductResolution,
} from "../../src/core/dlsiteCacheResolution.ts";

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

const parsed = (result: DlsiteFetchResult): DlsiteProductResolution => ({
  kind: "html",
  outcome: "ok",
  fetchedAt: NOW - 10,
  expiresAt: NOW + 1,
  revision: "r1",
  result,
});

test("強制取得が取り直すのは、失敗の記録と、解析に失敗した snapshot だけ。解析できる ok の snapshot は使う", () => {
  const info: DlsiteWorkInfo = {
    rjCode: "RJ000001",
    title: "t",
    circle: "c",
    cvs: [],
    genreTags: [],
    ageRating: "全年齢",
    coverUrl: null,
    url: "",
  };
  assert.equal(dlsiteForceRefetches(failure(NOW + 1)), true);
  assert.equal(
    dlsiteForceRefetches(parsed({ ok: false, kind: "parse_error", message: "x" })),
    true,
  );
  assert.equal(dlsiteForceRefetches(parsed({ ok: true, info })), false);
  assert.equal(dlsiteForceRefetches({ kind: "miss", reason: "ttl_expired" }), false);
});
