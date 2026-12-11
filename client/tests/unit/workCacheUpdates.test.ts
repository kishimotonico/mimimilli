import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiError, mockApi } from "../helpers/api";
import { buildScanCandidate, buildScanDiagnostics } from "../helpers/builders";
import { SCAN_CANDIDATES_QUERY_KEY } from "../../src/entities/scan/scanCandidatesCache";
import {
  QueryClient,
  QueryObserver,
  type QueryKey,
  type QueryObserverOptions,
} from "@tanstack/react-query";
import {
  emptyDlsiteState,
  type Work,
  type WorkEditSnapshot,
  type WorkSourceMutationResult,
  workspacePath,
} from "@mimimilli/shared";
import { smartFolderCountsQueryOptions } from "../../src/entities/smart-folder/queryOptions";
import { libraryTotalQueryOptions } from "../../src/entities/work/libraryTotalQueryOptions";
import { invalidateFresh } from "../../src/shared/api/invalidateFresh";
import { WORK_QUERY_KEYS } from "../../src/entities/work/queryKeys";
import { LIBRARY_QUERY_KEYS } from "../../src/entities/library/queryKeys";
import { SMART_FOLDER_QUERY_KEYS } from "../../src/entities/smart-folder/queryKeys";
import { TAG_QUERY_KEYS } from "../../src/entities/tag/queryKeys";
import { PLAYLIST_QUERY_KEYS } from "../../src/entities/playlist/queryKeys";
import { FILE_SYSTEM_QUERY_KEYS } from "../../src/entities/file-system/queryKeys";
import { SCAN_QUERY_KEYS } from "../../src/entities/scan/queryKeys";
import {
  updateCachesAfterBookmark,
  updateCachesAfterBulkBookmark,
  updateCachesAfterBulkTagChange,
  updateCachesAfterBulkUnregistration,
  updateCachesAfterDlsiteLinkageChange,
  updateCachesAfterDlsiteFetch,
  updateCachesAfterDlsiteSyncFetch,
  updateCachesAfterIdentityReassign,
  markWorkDetailStaleAfterResumeSave,
  updateCachesAfterCompletion,
  updateCachesAfterLastPlayed,
  updateCachesAfterLibraryScan,
  updateCachesAfterMissingUnregistration,
  updateCachesAfterPlaybackPrepared,
  updateCachesAfterRegistration,
  updateCachesAfterResumeSave,
  updateCachesAfterSourceEdit,
  updateCachesAfterUnregistration,
} from "../../src/entities/work/model/workCacheUpdates";
import { createTestQueryClient } from "../helpers/render";

beforeEach(() => {
  mockApi({ "GET /api/scan/candidates": { scanCompleted: true, candidates: [] } });
});

const variantId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

function makeWork(overrides: Partial<Work> = {}): Work {
  return {
    id: "w1",
    title: "作品",
    cover: null,
    coverKind: "none",
    coverImage: null,
    status: "ok",
    placementKind: "folder",
    physicalPath: "/lib/w1",
    relativePath: workspacePath("w1"),
    totalDurationSec: 120,
    addedAt: "2025-01-01T00:00:00.000Z",
    errorMessage: null,
    urls: [],
    tags: [],
    bookmarked: false,
    lastPlayedAt: null,
    lastCompletedAt: null,
    dlsite: emptyDlsiteState(),
    defaultVariantId: variantId,
    createdAt: null,
    variants: [],
    resume: null,
    ...overrides,
  };
}

function makeSnapshot(id: string, title = "新タイトル"): WorkEditSnapshot {
  return {
    sourceRevision: "rev-2",
    id,
    physicalPath: `/lib/${id}`,
    relativePath: workspacePath(id),
    title,
    tags: [],
    urls: [],
    coverImage: null,
    dlsite: { rjCode: null, status: "none", appliedTags: [] },
  };
}

function mutationResult(id: string): WorkSourceMutationResult {
  return { snapshot: makeSnapshot(id), projection: { status: "published" } };
}

const emptyPages = { pages: [{ items: [], total: 0 }], pageParams: [{ page: 1 }] };

const KEYS = {
  detail1: WORK_QUERY_KEYS.detail("w1"),
  source1: WORK_QUERY_KEYS.source("w1"),
  detail2: WORK_QUERY_KEYS.detail("w2"),
  source2: WORK_QUERY_KEYS.source("w2"),
  list: WORK_QUERY_KEYS.list({ sort: "added-desc" }),
  otherList: WORK_QUERY_KEYS.list({ sort: "title-asc" }),
  total: WORK_QUERY_KEYS.total(),
  groupValues: LIBRARY_QUERY_KEYS.groups({ name: "sf-1", groupBy: "prefix:cv" }),
  tags: TAG_QUERY_KEYS.all(),
  smartWorks: LIBRARY_QUERY_KEYS.works({ name: "sf-1" }),
  smartFolders: SMART_FOLDER_QUERY_KEYS.all(),
  playlists: PLAYLIST_QUERY_KEYS.list(),
  playlistDetail: PLAYLIST_QUERY_KEYS.detail("p1"),
  smartFolderCounts: SMART_FOLDER_QUERY_KEYS.counts(),
  fs: FILE_SYSTEM_QUERY_KEYS.directory("dlsite"),
  fsText: FILE_SYSTEM_QUERY_KEYS.text("dlsite/readme.txt"),
  diagnostics: SCAN_QUERY_KEYS.diagnostics(),
  scanRecord: SCAN_QUERY_KEYS.last(),
  candidates: SCAN_QUERY_KEYS.candidates(),
} satisfies Record<string, QueryKey>;

type KeyName = keyof typeof KEYS;

function seededClient(): QueryClient {
  const queryClient = createTestQueryClient({ staleTime: Infinity });
  queryClient.setQueryData(KEYS.detail1, makeWork());
  queryClient.setQueryData(KEYS.source1, makeSnapshot("w1", "作品"));
  queryClient.setQueryData(KEYS.detail2, makeWork({ id: "w2" }));
  queryClient.setQueryData(KEYS.source2, makeSnapshot("w2", "作品2"));
  queryClient.setQueryData(KEYS.list, structuredClone(emptyPages));
  queryClient.setQueryData(KEYS.otherList, structuredClone(emptyPages));
  queryClient.setQueryData(KEYS.total, { items: [], total: 0 });
  queryClient.setQueryData(KEYS.groupValues, []);
  queryClient.setQueryData(KEYS.tags, []);
  queryClient.setQueryData(KEYS.smartWorks, structuredClone(emptyPages));
  queryClient.setQueryData(KEYS.smartFolders, []);
  queryClient.setQueryData(KEYS.playlists, []);
  queryClient.setQueryData(KEYS.playlistDetail, { items: [] });
  queryClient.setQueryData(KEYS.smartFolderCounts, {});
  queryClient.setQueryData(KEYS.fs, { entries: [] });
  queryClient.setQueryData(KEYS.fsText, "text");
  queryClient.setQueryData(KEYS.diagnostics, buildScanDiagnostics());
  queryClient.setQueryData(KEYS.scanRecord, { finishedAt: null });
  queryClient.setQueryData(KEYS.candidates, []);
  return queryClient;
}

function invalidatedKeys(queryClient: QueryClient): KeyName[] {
  return (Object.keys(KEYS) as KeyName[]).filter(
    (name) => queryClient.getQueryState(KEYS[name])?.isInvalidated === true,
  );
}

function removedKeys(queryClient: QueryClient): KeyName[] {
  return (Object.keys(KEYS) as KeyName[]).filter(
    (name) => queryClient.getQueryState(KEYS[name]) === undefined,
  );
}

const LIBRARY_VIEWS: KeyName[] = [
  "list",
  "otherList",
  "total",
  "groupValues",
  "tags",
  "smartWorks",
  "smartFolderCounts",
  "playlists",
  "playlistDetail",
];
const REGISTRATION_VIEWS: KeyName[] = [...LIBRARY_VIEWS, "fs", "diagnostics", "scanRecord"];

function sorted(names: KeyName[]): KeyName[] {
  return [...names].sort();
}

describe("meta 編集の必須更新", () => {
  it("source へ応答の snapshot を書き戻し、詳細・一覧系・グループの値・タグ・SF を無効化する", async () => {
    const queryClient = seededClient();

    await updateCachesAfterSourceEdit(queryClient, mutationResult("w1"));

    expect(sorted(invalidatedKeys(queryClient))).toEqual(
      sorted(["detail1", ...LIBRARY_VIEWS, "diagnostics"]),
    );
    expect(queryClient.getQueryData(KEYS.source1)).toEqual(makeSnapshot("w1"));
  });

  it("詳細の title・tags・urls は、投影が済んだときだけ snapshot の値へ書き換える", async () => {
    for (const [projection, written] of [
      [{ status: "published" }, true],
      [{ status: "pending", reason: "error" }, false],
    ] as const) {
      const queryClient = seededClient();
      const before = queryClient.getQueryData<Work>(KEYS.detail1);

      await updateCachesAfterSourceEdit(queryClient, {
        snapshot: makeSnapshot("w1", "書き戻したタイトル"),
        projection,
      });

      expect(queryClient.getQueryData<Work>(KEYS.detail1)?.title).toBe(
        written ? "書き戻したタイトル" : before?.title,
      );
    }
  });
});

describe("再生開始時の投影反映", () => {
  it("詳細へ応答の Work を書き戻し、詳細自体は無効化しない", async () => {
    const queryClient = seededClient();
    const prepared = makeWork({ title: "投影後" });

    updateCachesAfterPlaybackPrepared(queryClient, prepared);

    expect(queryClient.getQueryData(KEYS.detail1)).toEqual(prepared);
    // 件数だけを取り直し（待たない）、定義の一覧と開いている一覧の並びは動かさない（ADR-0040）
    await vi.waitFor(() => expect(invalidatedKeys(queryClient)).toEqual(["smartFolderCounts"]));
  });
});

describe("再開位置の保存の必須更新", () => {
  const resume = { variantId, trackId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", offsetSec: 33 };

  it("詳細の resume だけを保存した値へ差し替え、何も無効化しない", () => {
    const queryClient = seededClient();

    updateCachesAfterResumeSave(queryClient, "w1", resume);

    expect(queryClient.getQueryData<Work>(KEYS.detail1)?.resume).toEqual(resume);
    expect(invalidatedKeys(queryClient)).toEqual([]);
  });

  it("同じ値なら詳細のオブジェクトを差し替えない", () => {
    const queryClient = seededClient();
    updateCachesAfterResumeSave(queryClient, "w1", resume);
    const before = queryClient.getQueryData<Work>(KEYS.detail1);

    updateCachesAfterResumeSave(queryClient, "w1", { ...resume });

    expect(queryClient.getQueryData<Work>(KEYS.detail1)).toBe(before);
  });

  it("詳細を開いていない作品には何も書かない", () => {
    const queryClient = seededClient();

    updateCachesAfterResumeSave(queryClient, "w-unknown", resume);

    expect(queryClient.getQueryState(WORK_QUERY_KEYS.detail("w-unknown"))).toBeUndefined();
  });
});

describe("最終再生の必須更新", () => {
  it("詳細の lastPlayedAt を応答値へ差し替え、一覧とグループは stale にするだけで、件数は取り直す", async () => {
    const queryClient = seededClient();
    const refetched: QueryKey[] = [];
    const observe = (key: QueryKey) =>
      new QueryObserver(queryClient, {
        queryKey: key,
        queryFn: async () => {
          refetched.push(key);
          return queryClient.getQueryData(key) ?? null;
        },
        staleTime: Infinity,
      }).subscribe(() => {});
    const unsubscribes = [KEYS.list, KEYS.groupValues, KEYS.smartFolderCounts].map(observe);
    refetched.length = 0;

    await updateCachesAfterLastPlayed(queryClient, "w1", "2026-12-06T10:00:00.000Z");
    unsubscribes.forEach((unsubscribe) => unsubscribe());

    expect(queryClient.getQueryData<Work>(KEYS.detail1)?.lastPlayedAt).toBe(
      "2026-12-06T10:00:00.000Z",
    );
    expect(sorted(invalidatedKeys(queryClient))).toEqual(
      sorted(["list", "otherList", "smartWorks", "groupValues"]),
    );
    expect(refetched).toEqual([KEYS.smartFolderCounts]);
  });
});

describe("聴了の必須更新", () => {
  it("詳細の lastCompletedAt を応答値へ、resume を空へ差し替え、一覧は stale にするだけで、グループと件数は触らない", async () => {
    const queryClient = seededClient();
    const resume = {
      variantId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      trackId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      offsetSec: 33,
    };
    queryClient.setQueryData(KEYS.detail1, makeWork({ resume }));

    await updateCachesAfterCompletion(queryClient, "w1", {
      lastCompletedAt: "2026-12-06T10:00:00.000Z",
      resume: null,
    });

    const work = queryClient.getQueryData<Work>(KEYS.detail1);
    expect(work?.lastCompletedAt).toBe("2026-12-06T10:00:00.000Z");
    expect(work?.resume).toBeNull();
    expect(sorted(invalidatedKeys(queryClient))).toEqual(
      sorted(["list", "otherList", "smartWorks"]),
    );
  });

  it("resume を渡さなければ詳細の続きからに触らない", async () => {
    const queryClient = seededClient();
    const resume = {
      variantId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      trackId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      offsetSec: 33,
    };
    queryClient.setQueryData(KEYS.detail1, makeWork({ resume }));

    await updateCachesAfterCompletion(queryClient, "w1", {
      lastCompletedAt: "2026-12-06T10:00:00.000Z",
    });

    const work = queryClient.getQueryData<Work>(KEYS.detail1);
    expect(work?.lastCompletedAt).toBe("2026-12-06T10:00:00.000Z");
    expect(work?.resume).toEqual(resume);
  });

  it("古い時刻の応答で、新しい lastCompletedAt を上書きしない", async () => {
    const queryClient = seededClient();
    queryClient.setQueryData(
      KEYS.detail1,
      makeWork({ lastCompletedAt: "2026-12-06T10:00:00.000Z" }),
    );

    await updateCachesAfterCompletion(queryClient, "w1", {
      lastCompletedAt: "2026-12-06T09:00:00.000Z",
    });

    expect(queryClient.getQueryData<Work>(KEYS.detail1)?.lastCompletedAt).toBe(
      "2026-12-06T10:00:00.000Z",
    );
  });
});

describe("最終再生の応答の順序", () => {
  it("古い時刻の応答で、新しい lastPlayedAt を上書きしない", async () => {
    const queryClient = seededClient();
    queryClient.setQueryData(KEYS.detail1, makeWork({ lastPlayedAt: "2026-12-06T10:00:00.000Z" }));

    await updateCachesAfterLastPlayed(queryClient, "w1", "2026-12-06T09:00:00.000Z");

    expect(queryClient.getQueryData<Work>(KEYS.detail1)?.lastPlayedAt).toBe(
      "2026-12-06T10:00:00.000Z",
    );
  });

  it("古い時刻の応答では、詳細を書き直さない（fresh 扱いにしない）", async () => {
    const queryClient = seededClient();
    queryClient.setQueryData(KEYS.detail1, makeWork({ lastPlayedAt: "2026-12-06T10:00:00.000Z" }));
    markWorkDetailStaleAfterResumeSave(queryClient, "w1");
    const before = queryClient.getQueryState(KEYS.detail1);

    await updateCachesAfterLastPlayed(queryClient, "w1", "2026-12-06T09:00:00.000Z");

    const after = queryClient.getQueryState(KEYS.detail1);
    expect(after?.dataUpdatedAt).toBe(before?.dataUpdatedAt);
    expect(after?.isInvalidated).toBe(true);
  });

  it("詳細の取得が進行中のとき、その古い応答が返っても stale のままにする", async () => {
    const queryClient = seededClient();
    let resolve!: (work: Work) => void;
    const inFlight = queryClient.fetchQuery({
      queryKey: KEYS.detail1,
      queryFn: () => new Promise<Work>((r) => (resolve = r)),
      staleTime: 0,
    });
    expect(queryClient.getQueryState(KEYS.detail1)?.fetchStatus).toBe("fetching");

    await updateCachesAfterLastPlayed(queryClient, "w1", "2026-12-06T10:00:00.000Z");
    resolve(makeWork({ lastPlayedAt: null }));
    await inFlight;

    expect(queryClient.getQueryState(KEYS.detail1)?.isInvalidated).toBe(true);
  });

  it("再開位置の保存で付けた stale を、最終再生の差し替えで消さない", async () => {
    const queryClient = seededClient();
    markWorkDetailStaleAfterResumeSave(queryClient, "w1");
    expect(queryClient.getQueryState(KEYS.detail1)?.isInvalidated).toBe(true);

    await updateCachesAfterLastPlayed(queryClient, "w1", "2026-12-06T10:00:00.000Z");

    expect(queryClient.getQueryData<Work>(KEYS.detail1)?.lastPlayedAt).toBe(
      "2026-12-06T10:00:00.000Z",
    );
    expect(queryClient.getQueryState(KEYS.detail1)?.isInvalidated).toBe(true);
  });
});

describe("bookmark の必須更新", () => {
  it("詳細の bookmarked だけを書き換え、resume は触らない", async () => {
    const queryClient = seededClient();
    const resume = { variantId, trackId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", offsetSec: 12 };
    queryClient.setQueryData(KEYS.detail1, makeWork({ resume }));

    await updateCachesAfterBookmark(queryClient, { workId: "w1", bookmarked: true });

    expect(queryClient.getQueryData<Work>(KEYS.detail1)).toMatchObject({
      bookmarked: true,
      resume,
      title: "作品",
    });
  });

  it("一覧（works の list 形と libraryWorks）・グループの値・スマートフォルダーの件数だけを無効化し、総件数・詳細は無効化しない", async () => {
    const queryClient = seededClient();

    await updateCachesAfterBookmark(queryClient, { workId: "w1", bookmarked: true });

    expect(sorted(invalidatedKeys(queryClient))).toEqual(
      sorted(["list", "otherList", "smartWorks", "groupValues", "smartFolderCounts"]),
    );
  });

  it("画面が引き受けた一覧は無効化せず、observer のない他の一覧は再取得せず stale にする", async () => {
    const queryClient = seededClient();
    let fetchCount = 0;
    const observer = new QueryObserver(queryClient, {
      queryKey: KEYS.list,
      queryFn: () => {
        fetchCount += 1;
        return Promise.resolve(emptyPages);
      },
    });
    const unsubscribe = observer.subscribe(() => {});

    await updateCachesAfterBookmark(queryClient, { workId: "w1", bookmarked: true }, KEYS.list);
    unsubscribe();

    expect(queryClient.getQueryCache().find({ queryKey: KEYS.list })?.isStale()).toBe(false);
    expect(queryClient.getQueryCache().find({ queryKey: KEYS.otherList })?.isStale()).toBe(true);
    expect(queryClient.getQueryCache().find({ queryKey: KEYS.smartWorks })?.isStale()).toBe(true);
    expect(fetchCount).toBe(0);
  });
});

describe("初回の取得の途中で作品が変わったとき", () => {
  it("件数は進行中の古い応答でなく、変更後の値で取り直される", async () => {
    const queryClient = createTestQueryClient();
    let served = 0;
    const resolvers: Array<(counts: Record<string, number>) => void> = [];
    const observer = new QueryObserver(queryClient, {
      queryKey: SMART_FOLDER_QUERY_KEYS.counts(),
      queryFn: () =>
        new Promise<Record<string, number>>((resolve) => {
          served += 1;
          resolvers.push(resolve);
        }),
    });
    const unsubscribe = observer.subscribe(() => {});
    await vi.waitFor(() => expect(resolvers).toHaveLength(1));

    const updating = updateCachesAfterBookmark(queryClient, { workId: "w1", bookmarked: true });
    resolvers[0]!({ fav: 0 });
    await vi.waitFor(() => expect(resolvers).toHaveLength(2));
    resolvers[1]!({ fav: 1 });
    await updating;
    unsubscribe();

    expect(served).toBe(2);
    expect(queryClient.getQueryData(SMART_FOLDER_QUERY_KEYS.counts())).toEqual({ fav: 1 });
  });
});

describe("件数の取得", () => {
  it("最後の購読が外れたら進行中の取得を中断する（古い応答が件数に残らない）", async () => {
    let signal: AbortSignal | undefined;
    mockApi({
      "GET /api/smart-folders/counts": (request) => {
        signal = request.init?.signal ?? undefined;
        return new Promise(() => {});
      },
    });
    const queryClient = createTestQueryClient();
    const observer = new QueryObserver(queryClient, smartFolderCountsQueryOptions);
    const unsubscribe = observer.subscribe(() => {});
    await vi.waitFor(() => expect(signal).toBeDefined());

    unsubscribe();

    expect(signal?.aborted).toBe(true);
  });
});

describe("購読が外れたときの取得の中断", () => {
  async function abortedAfterUnsubscribe<TQueryFnData, TData, TQueryKey extends QueryKey>(
    routes: Record<string, unknown>,
    options: QueryObserverOptions<TQueryFnData, Error, TData, TQueryFnData, TQueryKey>,
  ) {
    let signal: AbortSignal | undefined;
    mockApi(
      Object.fromEntries(
        Object.keys(routes).map((key) => [
          key,
          (request) => {
            signal = request.init?.signal ?? undefined;
            return new Promise(() => {});
          },
        ]),
      ),
    );
    const observer = new QueryObserver(createTestQueryClient(), options);
    const unsubscribe = observer.subscribe(() => {});
    await vi.waitFor(() => expect(signal).toBeDefined());
    unsubscribe();
    return signal?.aborted;
  }

  it("作品の総件数", async () => {
    expect(
      await abortedAfterUnsubscribe({ "POST /api/library/works": null }, libraryTotalQueryOptions),
    ).toBe(true);
  });
});

describe("invalidateFresh", () => {
  it("observer の無い取得（fetchQuery）は取り消さない", async () => {
    const queryClient = createTestQueryClient();
    let resolve!: (value: string) => void;
    const fetching = queryClient.fetchQuery({
      queryKey: ["scan", "last"],
      queryFn: () => new Promise<string>((r) => (resolve = r)),
    });

    const invalidating = invalidateFresh(queryClient, { queryKey: ["scan"] });
    resolve("done");
    await invalidating;

    await expect(fetching).resolves.toBe("done");
  });

  it("refetchType: none で取得中のクエリを無効化したら、取得が終わったあとにもう一度 stale にする", async () => {
    const queryClient = createTestQueryClient();
    let resolve!: (value: string) => void;
    const fetching = queryClient.fetchQuery({
      queryKey: ["works", "list", "x"],
      queryFn: () => new Promise<string>((r) => (resolve = r)),
    });

    await invalidateFresh(queryClient, { queryKey: ["works"], refetchType: "none" });
    expect(queryClient.getQueryState(["works", "list", "x"])?.isInvalidated).toBe(true);
    resolve("old order");
    await fetching;

    expect(queryClient.getQueryState(["works", "list", "x"])?.isInvalidated).toBe(true);
    expect(queryClient.getQueryData(["works", "list", "x"])).toBe("old order");
  });

  it("取得中にクエリが remove されたら、取り直しの待ちの購読を残さない", async () => {
    const queryClient = createTestQueryClient();
    const cache = queryClient.getQueryCache();
    const fetching = queryClient.fetchQuery({
      queryKey: ["works", "list", "x"],
      queryFn: () => new Promise<string>(() => {}),
    });
    fetching.catch(() => {});

    await invalidateFresh(queryClient, { queryKey: ["works"], refetchType: "none" });
    expect(cache.hasListeners()).toBe(true);
    queryClient.removeQueries({ queryKey: ["works", "list", "x"] });

    expect(cache.hasListeners()).toBe(false);
    expect(queryClient.getQueryState(["works", "list", "x"])).toBeUndefined();
  });

  it("refetchType: none の取得中の待ちは、取得を取り消さず、取得中でないクエリには何もしない", async () => {
    const queryClient = createTestQueryClient();
    queryClient.setQueryData(["works", "idle"], "v");

    await invalidateFresh(queryClient, { queryKey: ["works"], refetchType: "none" });

    expect(queryClient.getQueryState(["works", "idle"])?.isInvalidated).toBe(true);
    expect(queryClient.getQueryData(["works", "idle"])).toBe("v");
  });
});

describe("登録・スキャン完了の必須更新", () => {
  it("登録は登録の集合に加えて全詳細を無効化する（再登録で古い詳細・sourceRevision を残さない）", async () => {
    const queryClient = seededClient();

    await updateCachesAfterRegistration(queryClient);

    expect(sorted(invalidatedKeys(queryClient))).toEqual(
      sorted([...REGISTRATION_VIEWS, "detail1", "source1", "detail2", "source2"]),
    );
  });

  it("登録・解除は、サーバーの応答で候補一覧を置き換え、取得に失敗しても reject しない", async () => {
    const found = buildScanCandidate({ path: "戻った作品" });
    const api = mockApi({
      "GET /api/scan/candidates": { scanCompleted: true, candidates: [found] },
    });
    const queryClient = seededClient();

    await updateCachesAfterUnregistration(queryClient, "w1");
    expect(queryClient.getQueryData(KEYS.candidates)).toEqual({
      scanCompleted: true,
      candidates: [found],
    });

    queryClient.setQueryData(KEYS.candidates, []);
    await expect(updateCachesAfterRegistration(queryClient)).resolves.toEqual({
      scanCompleted: true,
      candidates: [found],
    });
    expect(queryClient.getQueryData(KEYS.candidates)).toEqual({
      scanCompleted: true,
      candidates: [found],
    });
    expect(api.requestsTo("GET /api/scan/candidates")).toHaveLength(2);

    mockApi({ "GET /api/scan/candidates": apiError(500, "internal") });
    await expect(updateCachesAfterRegistration(queryClient)).resolves.toBeNull();
  });

  it("スキャン完了は登録の集合に加えて全詳細を無効化する", async () => {
    const queryClient = seededClient();

    await updateCachesAfterLibraryScan(queryClient);

    expect(sorted(invalidatedKeys(queryClient))).toEqual(
      sorted([...REGISTRATION_VIEWS, "detail1", "source1", "detail2", "source2"]),
    );
  });
});

describe("登録解除の必須更新", () => {
  it("単体は登録の集合と解除した作品の詳細だけを無効化し、キャッシュは消さない（開いている詳細が404になり、補正が走る）", async () => {
    const queryClient = seededClient();

    await updateCachesAfterUnregistration(queryClient, "w1");

    expect(removedKeys(queryClient)).toEqual([]);
    expect(sorted(invalidatedKeys(queryClient))).toEqual(
      sorted([...REGISTRATION_VIEWS, "detail1"]),
    );
  });

  it("missing 一括は登録の集合と全詳細を無効化する（どの作品が消えたか応答に無い）", async () => {
    const queryClient = seededClient();

    await updateCachesAfterMissingUnregistration(queryClient);

    expect(removedKeys(queryClient)).toEqual([]);
    expect(sorted(invalidatedKeys(queryClient))).toEqual(
      sorted([...REGISTRATION_VIEWS, "detail1", "source1", "detail2", "source2"]),
    );
  });
});

describe("ID 再採番の必須更新", () => {
  it("新 id の source へ応答の snapshot を書き戻し、全詳細と登録の集合を無効化する", async () => {
    const queryClient = seededClient();
    const result = mutationResult("w-new");

    await updateCachesAfterIdentityReassign(queryClient, result);

    expect(queryClient.getQueryData(WORK_QUERY_KEYS.source("w-new"))).toEqual(result.snapshot);
    expect(sorted(invalidatedKeys(queryClient))).toEqual(
      sorted([...REGISTRATION_VIEWS, "detail1", "source1", "detail2", "source2"]),
    );
  });
});

describe("DLsite の必須更新", () => {
  it("単体適用は source を書き戻して残し、詳細・一覧系・グループの値・タグ・SF を無効化する", async () => {
    const queryClient = seededClient();

    await updateCachesAfterDlsiteLinkageChange(queryClient, mutationResult("w1"));

    expect(queryClient.getQueryData(KEYS.source1)).toEqual(makeSnapshot("w1"));
    expect(sorted(invalidatedKeys(queryClient))).toEqual(
      sorted(["detail1", ...LIBRARY_VIEWS, "diagnostics"]),
    );
  });

  it("情報の取得は同じRJコードの詳細と一覧系を無効化し、別コードの詳細と source は残す", async () => {
    const queryClient = seededClient();
    queryClient.setQueryData(
      KEYS.detail1,
      makeWork({ dlsite: { ...emptyDlsiteState(), rjCode: "RJ000001" } }),
    );
    queryClient.setQueryData(
      KEYS.detail2,
      makeWork({ id: "w2", dlsite: { ...emptyDlsiteState(), rjCode: "RJ000002" } }),
    );

    await updateCachesAfterDlsiteFetch(queryClient, ["rj000001"]);

    expect(sorted(invalidatedKeys(queryClient))).toEqual(
      sorted(["detail1", ...LIBRARY_VIEWS, "diagnostics"]),
    );
  });

  describe("DLsiteの同期取得", () => {
    it("同じRJコードの作品を無効化し、候補キャッシュに同じコードの候補が無ければ候補一覧は取り直さない", async () => {
      const api = mockApi({ "GET /api/scan/candidates": { scanCompleted: true, candidates: [] } });
      const queryClient = seededClient();
      queryClient.setQueryData(
        KEYS.detail1,
        makeWork({ dlsite: { ...emptyDlsiteState(), rjCode: "RJ000001" } }),
      );
      queryClient.setQueryData(SCAN_CANDIDATES_QUERY_KEY, {
        scanCompleted: true,
        candidates: [buildScanCandidate({ path: "a", rjCode: "RJ000002" })],
      });

      await updateCachesAfterDlsiteSyncFetch(queryClient, "RJ000001");

      expect(sorted(invalidatedKeys(queryClient))).toEqual(
        sorted(["detail1", ...LIBRARY_VIEWS, "diagnostics"]),
      );
      expect(api.requestsTo("GET /api/scan/candidates")).toHaveLength(0);
    });

    it("キャッシュ済みの候補一覧に同じRJコードの候補があるときだけ、候補一覧を取り直す", async () => {
      const api = mockApi({ "GET /api/scan/candidates": { scanCompleted: true, candidates: [] } });
      const queryClient = seededClient();
      queryClient.setQueryData(SCAN_CANDIDATES_QUERY_KEY, {
        scanCompleted: true,
        candidates: [buildScanCandidate({ path: "a", rjCode: "rj000001" })],
      });

      await updateCachesAfterDlsiteSyncFetch(queryClient, "RJ000001");

      expect(api.requestsTo("GET /api/scan/candidates")).toHaveLength(1);
    });
  });
});

describe("一括操作の必須更新", () => {
  const workIdsKey = LIBRARY_QUERY_KEYS.workIds({ name: "sf-1", sort: "added-desc" });

  function clientWithWorkIds(): QueryClient {
    const queryClient = seededClient();
    queryClient.setQueryData(workIdsKey, { ids: ["w1"], bookmarkedIds: [] });
    return queryClient;
  }

  const isInvalidated = (queryClient: QueryClient, key: QueryKey) =>
    queryClient.getQueryState(key)?.isInvalidated === true;

  it("お気に入り: 変わった作品の詳細だけを書き換え、作品ID一覧も作品一覧と同じく取り直す", async () => {
    const queryClient = clientWithWorkIds();

    await updateCachesAfterBulkBookmark(queryClient, true, ["w1"]);

    expect(queryClient.getQueryData<Work>(KEYS.detail1)?.bookmarked).toBe(true);
    expect(queryClient.getQueryData<Work>(KEYS.detail2)?.bookmarked).toBe(false);
    expect(isInvalidated(queryClient, workIdsKey)).toBe(true);
    expect(isInvalidated(queryClient, KEYS.smartWorks)).toBe(true);
  });

  it("タグ・登録解除: 対象の作品の詳細と編集基準だけを無効化し、作品ID一覧も取り直す", async () => {
    for (const update of [updateCachesAfterBulkTagChange, updateCachesAfterBulkUnregistration]) {
      const queryClient = clientWithWorkIds();

      await update(queryClient, ["w1"]);

      expect(isInvalidated(queryClient, KEYS.detail1)).toBe(true);
      expect(isInvalidated(queryClient, KEYS.source1)).toBe(true);
      expect(isInvalidated(queryClient, KEYS.detail2)).toBe(false);
      expect(isInvalidated(queryClient, KEYS.source2)).toBe(false);
      expect(isInvalidated(queryClient, workIdsKey)).toBe(true);
    }
  });
});
