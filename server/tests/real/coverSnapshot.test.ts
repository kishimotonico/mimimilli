import assert from "node:assert/strict";
import { test } from "node:test";
import { THUMBNAIL_WIDTHS } from "@mimimilli/shared";
import {
  buildCoverSnapshot,
  isCoverSnapshotComplete,
  type CoverSnapshotInput,
} from "../../src/adapters/real/coverSnapshot.ts";
import { thumbnailCacheNames } from "../../src/adapters/real/thumbnailCache.ts";

function work(
  id: string,
  overrides: Partial<CoverSnapshotInput["works"][number]> = {},
): CoverSnapshotInput["works"][number] {
  return {
    id,
    coverImage: null,
    coverWidth: null,
    coverHeight: null,
    sourceSize: null,
    sourceMtimeMs: null,
    ...overrides,
  };
}

test("isCoverSnapshotComplete: 作品0件は不完全", () => {
  assert.equal(isCoverSnapshotComplete({ workCount: 0, validNames: new Set(), gaps: [] }), false);
});

test("isCoverSnapshotComplete: gap があると不完全", () => {
  assert.equal(
    isCoverSnapshotComplete({
      workCount: 1,
      validNames: new Set(),
      gaps: [{ workId: "w-1", reason: "work-load-failed" }],
    }),
    false,
  );
});

test("isCoverSnapshotComplete: 作品あり・gap なしは完全", () => {
  assert.equal(isCoverSnapshotComplete({ workCount: 1, validNames: new Set(), gaps: [] }), true);
});

test("buildCoverSnapshot: 読めずに外れた作品を work-load-failed として記録する", () => {
  const snapshot = buildCoverSnapshot({
    works: [work("work-ok")],
    skipped: [{ workId: "work-bad", reason: "invalid" }],
  });
  assert.deepEqual(snapshot.gaps, [{ workId: "work-bad", reason: "work-load-failed" }]);
  assert.equal(snapshot.workCount, 1);
});

test("buildCoverSnapshot: 画像はあるが元ファイルの stat が未計測の作品を cover-unmeasured として記録する", () => {
  const snapshot = buildCoverSnapshot({
    works: [work("work-unmeasured", { coverImage: "cover.jpg" })],
    skipped: [],
  });
  assert.deepEqual(snapshot.gaps, [{ workId: "work-unmeasured", reason: "cover-unmeasured" }]);
});

test("buildCoverSnapshot: 列の size・mtime から validNames を作り、ファイルは見ない", () => {
  const snapshot = buildCoverSnapshot({
    works: [
      work("work-a", {
        coverImage: "no-such-file.jpg",
        coverWidth: 100,
        coverHeight: 100,
        sourceSize: 1234,
        sourceMtimeMs: 1_700_000_000_123.5,
      }),
    ],
    skipped: [],
  });

  assert.equal(snapshot.gaps.length, 0);
  assert.deepEqual(
    snapshot.validNames,
    new Set(thumbnailCacheNames("work-a", { size: 1234, mtimeMs: 1_700_000_000_123.5 })),
  );
  assert.equal(snapshot.validNames.size, THUMBNAIL_WIDTHS.length);
});

test("buildCoverSnapshot: カバーなし作品は gap を立てず validNames も増やさない", () => {
  const snapshot = buildCoverSnapshot({ works: [work("work-no-cover")], skipped: [] });
  assert.equal(snapshot.gaps.length, 0);
  assert.equal(snapshot.validNames.size, 0);
  assert.equal(snapshot.workCount, 1);
});
