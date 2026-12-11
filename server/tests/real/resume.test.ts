import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { test } from "node:test";
import type { WorkRecord } from "@mimimilli/shared";
import { eq } from "drizzle-orm";
import { InvalidResumeError } from "../../src/errors.ts";
import { openDb } from "../../src/adapters/real/db.ts";
import { fetchProbeCache, probeDurationSec } from "../../src/adapters/real/probe.ts";
import { getWorkWithLiveProbe } from "../../src/adapters/real/workRefresh.ts";
import { workStates } from "../../src/adapters/real/userSchema.ts";
import {
  upsertTestWork,
  makeWork,
  resolvedDuration,
  createWorkRepos,
  getTestWork,
  saveTestResume,
} from "../helpers/workTestUtils.ts";
import { writeWav } from "../helpers/sampleLibrary.ts";
import { nextRecordedAt } from "../helpers/recordedAt.ts";
import { makeTestDirectory, makeTestScope } from "../helpers/testDirectory.ts";

function sampleWork(id: string): WorkRecord {
  const variantId = crypto.randomUUID();
  return makeWork({
    id,
    title: id,
    totalDurationSec: 90,
    defaultVariantId: variantId,
    variants: [
      {
        id: variantId,
        name: "default",
        tracks: [
          {
            id: crypto.randomUUID(),
            title: "first",
            file: "shared.wav",
            start: 0,
            end: 30,
            ...resolvedDuration(30),
          },
          {
            id: crypto.randomUUID(),
            title: "second",
            file: "shared.wav",
            start: 30,
            end: 90,
            ...resolvedDuration(60),
          },
        ],
      },
    ],
  });
}

test("レジュームは区間相対秒で保存され、並べ替え後もTrack IDで復元する", async (t) => {
  const scope = makeTestScope();
  t.after(scope.cleanup);
  const db = scope.own(openDb({ kind: "memory" }));
  const { catalog, user } = createWorkRepos(db);
  const work = sampleWork("resume-reorder");
  upsertTestWork(catalog, user, work);
  const variant = work.variants[0]!;
  const track = variant.tracks[1]!;

  assert.equal(
    saveTestResume(catalog, user, work.id, {
      variantId: variant.id,
      trackId: track.id,
      offsetSec: 15,
      at: nextRecordedAt(),
    }),
    true,
  );
  assert.deepEqual((await getTestWork(db, work.id))?.resume, {
    variantId: variant.id,
    trackId: track.id,
    offsetSec: 15,
  });

  upsertTestWork(catalog, user, {
    ...work,
    variants: [{ ...variant, tracks: [variant.tracks[1]!, variant.tracks[0]!] }],
  });
  assert.deepEqual((await getTestWork(db, work.id))?.resume, {
    variantId: variant.id,
    trackId: track.id,
    offsetSec: 15,
  });
});

test("保存時に所属と区間を検証し、読出し時に解決不能な行だけを無効化する", async (t) => {
  const scope = makeTestScope();
  t.after(scope.cleanup);
  const db = scope.own(openDb({ kind: "memory" }));
  const { catalog, user } = createWorkRepos(db);
  const work = sampleWork("resume-invalid");
  upsertTestWork(catalog, user, work);
  const variant = work.variants[0]!;
  const track = variant.tracks[1]!;

  assert.throws(
    () =>
      saveTestResume(catalog, user, work.id, {
        variantId: crypto.randomUUID(),
        trackId: track.id,
        offsetSec: 1,
        at: nextRecordedAt(),
      }),
    InvalidResumeError,
  );
  assert.throws(
    () =>
      saveTestResume(catalog, user, work.id, {
        variantId: variant.id,
        trackId: track.id,
        offsetSec: 61,
        at: nextRecordedAt(),
      }),
    InvalidResumeError,
  );

  const unresolvedTrackId = crypto.randomUUID();
  db.user
    .update(workStates)
    .set({
      resumeVariantId: variant.id,
      resumeTrackId: unresolvedTrackId,
      resumeOffsetSec: 10,
    })
    .where(eq(workStates.workId, work.id))
    .run();
  assert.equal((await getTestWork(db, work.id))?.resume, null);
  assert.equal(
    db.user.select().from(workStates).where(eq(workStates.workId, work.id)).get()?.resumeTrackId,
    unresolvedTrackId,
  );
});

test("end省略Trackは音声ファイルを300秒から60秒へ差し替えた後にoffset超過resumeを無効化する", async (t) => {
  const scope = makeTestScope();
  t.after(scope.cleanup);
  const directory = makeTestDirectory("resume-file-replacement");
  const db = scope.own(openDb({ kind: "memory" }));
  const { catalog, user } = createWorkRepos(db);
  const base = sampleWork("resume-probed-duration");
  const variant = base.variants[0]!;
  const track = { ...variant.tracks[0]!, start: 0, end: undefined };
  const work = {
    ...base,
    physicalPath: directory.path,
    variants: [{ ...variant, tracks: [track] }],
  };
  upsertTestWork(catalog, user, work);
  const cachePath = join(work.physicalPath, track.file);
  writeWav(cachePath, 300);
  assert.deepEqual(await probeDurationSec(db.catalog, cachePath, new Map()), {
    kind: "resolved",
    durationSec: 300,
  });

  assert.equal(
    saveTestResume(catalog, user, work.id, {
      variantId: variant.id,
      trackId: track.id,
      offsetSec: 200,
      at: nextRecordedAt(),
    }),
    true,
  );
  assert.equal((await getTestWork(db, work.id, dirname(directory.path)))?.resume?.offsetSec, 200);

  writeWav(cachePath, 60);
  assert.deepEqual(await probeDurationSec(db.catalog, cachePath, new Map()), {
    kind: "resolved",
    durationSec: 60,
  });
  assert.equal((await getTestWork(db, work.id, dirname(directory.path)))?.resume, null);
  assert.throws(
    () =>
      saveTestResume(catalog, user, work.id, {
        variantId: variant.id,
        trackId: track.id,
        offsetSec: 200,
        at: nextRecordedAt(),
      }),
    InvalidResumeError,
  );
});

test("end省略Trackのファイル差し替え後もgetWorkはprobe cacheを書かず保存列を変えない", async (t) => {
  const scope = makeTestScope();
  t.after(scope.cleanup);
  const directory = makeTestDirectory("resume-file-replacement-get-no-write");
  const db = scope.own(openDb({ kind: "memory" }));
  const { query, catalog, user } = createWorkRepos(db);
  const base = sampleWork("resume-get-no-write");
  const variant = base.variants[0]!;
  const track = { ...variant.tracks[0]!, start: 0, end: undefined };
  const work = {
    ...base,
    physicalPath: directory.path,
    variants: [{ ...variant, tracks: [track] }],
  };
  upsertTestWork(catalog, user, work);
  const cachePath = join(work.physicalPath, track.file);
  writeWav(cachePath, 300);

  const root = dirname(directory.path);
  assert.equal((await getTestWork(db, work.id, root))?.variants[0]?.tracks[0]?.durationSec, null);
  assert.equal(fetchProbeCache(db, [cachePath]).size, 0);

  const prepared = await getWorkWithLiveProbe(db, query, catalog, work.id, root);
  assert.equal(prepared?.variants[0]?.tracks[0]?.durationSec, 300);
  const cached = fetchProbeCache(db, [cachePath]).get(cachePath);
  assert.ok(cached);
  const cachedSize = cached.size;
  const cachedMtime = cached.mtimeMs;

  writeWav(cachePath, 60);
  const afterGet = await getTestWork(db, work.id, root);
  assert.equal(afterGet?.variants[0]?.tracks[0]?.durationSec, 300);
  const afterCache = fetchProbeCache(db, [cachePath]).get(cachePath);
  assert.equal(afterCache?.size, cachedSize);
  assert.equal(afterCache?.mtimeMs, cachedMtime);
  assert.equal(afterCache?.durationSec, 300);
});

test("end省略Trackのファイル差し替え後、prepareWorkPlaybackはprobe cacheとdurationを更新する", async (t) => {
  const scope = makeTestScope();
  t.after(scope.cleanup);
  const directory = makeTestDirectory("resume-file-replacement-prepare");
  const db = scope.own(openDb({ kind: "memory" }));
  const { query, catalog, user } = createWorkRepos(db);
  const base = sampleWork("resume-prepare-duration");
  const variant = base.variants[0]!;
  const track = { ...variant.tracks[0]!, start: 0, end: undefined };
  const work = {
    ...base,
    physicalPath: directory.path,
    variants: [{ ...variant, tracks: [track] }],
  };
  upsertTestWork(catalog, user, work);
  const cachePath = join(work.physicalPath, track.file);
  writeWav(cachePath, 300);
  const root = dirname(directory.path);
  await getWorkWithLiveProbe(db, query, catalog, work.id, root);

  writeWav(cachePath, 60);
  const prepared = await getWorkWithLiveProbe(db, query, catalog, work.id, root);
  assert.equal(prepared?.variants[0]?.tracks[0]?.durationSec, 60);
  assert.equal(fetchProbeCache(db, [cachePath]).get(cachePath)?.durationSec, 60);
  assert.equal((await getTestWork(db, work.id, root))?.variants[0]?.tracks[0]?.durationSec, 60);
});
