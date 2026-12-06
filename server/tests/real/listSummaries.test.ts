// listSummaries がN+1にならないことと軽量投影の検証。
// SQL 発行数が作品数に比例しないこととtrack_count列の維持を確認する。
import assert from "node:assert/strict";
import { test } from "node:test";
import type { ResolvedPlaylist, WorkRecord } from "@mimimilli/shared";
import { emptyDlsiteState } from "@mimimilli/shared";
import { openDb, type Db } from "../../src/adapters/real/db.ts";
import { workDlsite, works } from "../../src/adapters/real/catalogSchema.ts";
import { refreshIntegrity } from "../../src/adapters/real/catalogIntegrity.ts";
import type { WorkQueryRepository } from "../../src/adapters/real/workQueryRepository.ts";
import {
  upsertTestWork,
  makeWork,
  resolvedDuration,
  createWorkRepos,
  folderMetaPath,
} from "../helpers/workTestUtils.ts";
import { eq } from "drizzle-orm";
import { makeTestScope } from "../helpers/testDirectory.ts";

function makePlaylist(trackCount: number, id = crypto.randomUUID()): ResolvedPlaylist {
  return {
    id,
    name: "default",
    tracks: Array.from({ length: trackCount }, (_, i) => ({
      id: crypto.randomUUID(),
      title: `track-${i + 1}`,
      file: `track-${i + 1}.wav`,
      ...resolvedDuration(60),
    })),
  };
}

function trackCountOf(query: WorkQueryRepository, id: string): number {
  const summary = query.listSummaries().summaries.find((s) => s.id === id);
  assert.ok(summary, `listSummaries に ${id} がありません`);
  return summary.trackCount;
}

test("track_count はデフォルトプレイリスト指定ありなら指定PLのトラック数", (t) => {
  const scope = makeTestScope();
  t.after(scope.cleanup);
  const db = scope.own(openDb({ kind: "memory" }));
  const { query, catalog, user } = createWorkRepos(db);
  const first = makePlaylist(3);
  const second = makePlaylist(1);
  upsertTestWork(
    catalog,
    user,
    makeWork({ id: "w-1", playlists: [first, second], defaultPlaylistId: second.id }),
  );
  assert.equal(trackCountOf(query, "w-1"), 1);
});

test("track_count はデフォルトプレイリスト指定なしなら先頭PLのトラック数", (t) => {
  const scope = makeTestScope();
  t.after(scope.cleanup);
  const db = scope.own(openDb({ kind: "memory" }));
  const { query, catalog, user } = createWorkRepos(db);
  upsertTestWork(
    catalog,
    user,
    makeWork({ id: "w-1", playlists: [makePlaylist(3), makePlaylist(1)], defaultPlaylistId: null }),
  );
  assert.equal(trackCountOf(query, "w-1"), 3);
});

test("track_count はプレイリストなしなら0", (t) => {
  const scope = makeTestScope();
  t.after(scope.cleanup);
  const db = scope.own(openDb({ kind: "memory" }));
  const { query, catalog, user } = createWorkRepos(db);
  upsertTestWork(catalog, user, makeWork({ id: "w-1", playlists: [], defaultPlaylistId: null }));
  assert.equal(trackCountOf(query, "w-1"), 0);
});

test("track_count は update でも再計算される", (t) => {
  const scope = makeTestScope();
  t.after(scope.cleanup);
  const db = scope.own(openDb({ kind: "memory" }));
  const { query, catalog, user } = createWorkRepos(db);
  const work = makeWork({ id: "w-1", playlists: [makePlaylist(2)], defaultPlaylistId: null });
  upsertTestWork(catalog, user, work);
  assert.equal(trackCountOf(query, "w-1"), 2);

  upsertTestWork(catalog, user, { ...work, playlists: [makePlaylist(5)] });
  assert.equal(trackCountOf(query, "w-1"), 5);
});

test("listSummaries の SQL 発行数は作品数に依存しない", (t) => {
  const scope = makeTestScope();
  t.after(scope.cleanup);
  const db = scope.own(openDb({ kind: "memory" }));
  const { query, catalog, user } = createWorkRepos(db);

  const countQueries = (): number => {
    let count = 0;
    const original = db.sqlite.query.bind(db.sqlite);
    db.sqlite.query = ((sql: string) => {
      count += 1;
      return original(sql);
    }) as Db["sqlite"]["query"];
    try {
      query.listSummaries();
    } finally {
      db.sqlite.query = original;
    }
    return count;
  };

  upsertTestWork(
    catalog,
    user,
    makeWork({ id: "w-1", playlists: [makePlaylist(1)], defaultPlaylistId: null }),
  );
  const n1 = countQueries();
  assert.ok(n1 > 0, "計測対象のクエリが発行されていません");

  for (let i = 2; i <= 100; i++) {
    upsertTestWork(
      catalog,
      user,
      makeWork({ id: `w-${i}`, playlists: [makePlaylist(1)], defaultPlaylistId: null }),
    );
  }
  const n100 = countQueries();
  assert.equal(n100, n1, `SQL 発行数が作品数に比例しています (N=1: ${n1}, N=100: ${n100})`);
});

test("work_dlsite 行がない作品は emptyDlsiteState() になる", (t) => {
  const scope = makeTestScope();
  t.after(scope.cleanup);
  const db = scope.own(openDb({ kind: "memory" }));
  const { query, catalog, user } = createWorkRepos(db);
  upsertTestWork(
    catalog,
    user,
    makeWork({ id: "w-1", playlists: [makePlaylist(1)], defaultPlaylistId: null }),
  );
  db.catalog.delete(workDlsite).where(eq(workDlsite.workId, "w-1")).run();

  const summary = query.listSummaries().summaries.find((s) => s.id === "w-1");
  assert.deepEqual(summary?.dlsite, {
    rjCode: null,
    status: "none",
    lastAttemptAt: null,
    error: null,
    errorKind: null,
    appliedTags: [],
  });
});

function unmeasuredWork(id: string): WorkRecord {
  const playlistId = crypto.randomUUID();
  return {
    id,
    title: `作品 ${id}`,
    cover: null,
    coverKind: "unmeasured",
    coverImage: "cover.jpg",
    status: "ok",
    placementKind: "folder",
    physicalPath: `/library/${id}`,
    totalDurationSec: 10,
    addedAt: "2026-07-19T00:00:00.000Z",
    errorMessage: null,
    urls: [],
    tags: [],
    defaultPlaylistId: playlistId,
    createdAt: null,
    playlists: [
      {
        id: playlistId,
        name: "default",
        tracks: [
          {
            id: crypto.randomUUID(),
            title: "track",
            file: "track.wav",
            ...resolvedDuration(60),
          },
        ],
      },
    ],
    bookmarked: false,
    lastPlayedAt: null,
    resume: null,
    dlsite: emptyDlsiteState(),
  };
}

test("listCoverSnapshotInput: カバーなしの作品は画像も stat も持たない", (t) => {
  const scope = makeTestScope();
  t.after(scope.cleanup);
  const db = scope.own(openDb({ kind: "memory" }));
  const { query, catalog, user } = createWorkRepos(db);
  upsertTestWork(
    catalog,
    user,
    makeWork({ id: "w-1", playlists: [makePlaylist(1)], defaultPlaylistId: null }),
  );
  assert.deepEqual(query.listCoverSnapshotInput().works, [
    {
      id: "w-1",
      coverImage: null,
      coverWidth: null,
      coverHeight: null,
      sourceSize: null,
      sourceMtimeMs: null,
    },
  ]);
});

test("listCoverSnapshotInput: 寸法未計測カバーの作品は画像だけを持ち、stat は null", (t) => {
  const scope = makeTestScope();
  t.after(scope.cleanup);
  const db = scope.own(openDb({ kind: "memory" }));
  const { query, catalog, user } = createWorkRepos(db);
  const unmeasured = unmeasuredWork("w-unmeasured");
  user.upsertWorkUserState(unmeasured);
  catalog.upsertWorkCatalog(unmeasured, {
    metaPath: folderMetaPath(unmeasured.physicalPath),
    cover: { image: "cover.jpg", dimensions: null, source: null },
  });
  assert.deepEqual(query.listCoverSnapshotInput().works, [
    {
      id: "w-unmeasured",
      coverImage: "cover.jpg",
      coverWidth: null,
      coverHeight: null,
      sourceSize: null,
      sourceMtimeMs: null,
    },
  ]);
});

test("listCoverSnapshotInput: 不整合の作品は works に載らず skipped に載る", (t) => {
  const scope = makeTestScope();
  t.after(scope.cleanup);
  const db = scope.own(openDb({ kind: "memory" }));
  const { query, catalog, user } = createWorkRepos(db);
  const unmeasured = unmeasuredWork("w-skipped-unmeasured");
  user.upsertWorkUserState(unmeasured);
  catalog.upsertWorkCatalog(unmeasured, {
    metaPath: folderMetaPath(unmeasured.physicalPath),
    cover: { image: "cover.jpg", dimensions: null, source: null },
  });
  db.catalog.update(works).set({ status: "unknown" }).where(eq(works.id, unmeasured.id)).run();
  refreshIntegrity(db);

  const input = query.listCoverSnapshotInput();
  assert.deepEqual(input.works, []);
  assert.deepEqual(
    input.skipped.map((skip) => skip.workId),
    [unmeasured.id],
  );
});
