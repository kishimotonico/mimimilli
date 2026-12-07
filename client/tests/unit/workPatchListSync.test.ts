// PATCH 後の一覧キャッシュ同期（3層設計）。
// アクティブ一覧は直接更新または reset、非表示キャッシュは stale 化のみ。

import { createElement, Suspense, type ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { Provider as JotaiProvider, createStore } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WORKS_DEFAULT_PAGE_SIZE, type Work, type WorkListItem } from "@mimimilli/shared";
import { LIBRARY_QUERY_KEYS } from "../../src/entities/library/queryKeys";
import { SETTINGS_QUERY_KEYS } from "../../src/entities/settings/queryKeys";
import { useLibraryBookmarkMutation } from "../../src/entities/library/model/useLibraryBookmarkMutation";
import {
  useLibrarySupportingQueries,
  useSuspenseLibraryWorks,
} from "../../src/features/library/model/useLibraryQueries";
import { usePatchWorkSourceMutation } from "../../src/entities/work/model/workMutations";
import { workDetailQueryOptions } from "../../src/entities/work/workDetailQueryOptions";
import type { ResolvedLibraryView } from "../../src/entities/library/resolveLibraryView";
import type { LibraryRoute } from "../../src/entities/navigation/model/appRoute";
import { mockApi, type ApiMock, type ApiRequest } from "../helpers/api";
import { defaultSmartFolders } from "../helpers/smartFolders";
import { buildWorksView } from "./fixtures/libraryNav";
import { nts } from "../helpers/tag";
import {
  buildResolvedPlaylist,
  buildScanDiagnostics,
  buildSettings,
  buildWork,
  buildWorkEditSnapshotOf,
  buildWorkListItem,
  buildWorkSourceMutationResult,
  buildWorksPage,
} from "../helpers/builders";
import { createTestQueryClient } from "../helpers/render";

const FOLDER_WORKS_ROUTE = "POST /api/library/works";

interface Scenario {
  view: ResolvedLibraryView;
  selectedWorkId: string | null;
}

function buildScenario(library: Partial<LibraryRoute> = {}): Scenario {
  return {
    view: buildWorksView(library),
    selectedWorkId: library.selectedWorkId ?? null,
  };
}

const baseNav = buildScenario({ selectedWorkId: "p1-w1" });

/** 表示中でない一覧キャッシュのキー。ページ以外の要求は解決済みの値で決まる */
function folderListKey(folderId: string) {
  const folder = defaultSmartFolders().find((item) => item.id === folderId)!;
  return LIBRARY_QUERY_KEYS.works({ query: folder.query, sort: "added-desc" });
}

interface WorksBody {
  query: { bookmarked: boolean | null };
  page: number;
  limit: number;
}

const bodyOf = (request: ApiRequest) => request.body as WorksBody;
/** 「お気に入り」の定義の一覧の取得か */
const isFavRequest = (request: ApiRequest) => bodyOf(request).query.bookmarked === true;

function makeWorkListItem(id: string, title = `作品 ${id}`): WorkListItem {
  return buildWorkListItem({ id, title, totalDurationSec: 60 });
}

function makeWorkDetail(id: string, title = `作品 ${id}`): Work {
  const playlist = buildResolvedPlaylist(1, ["track"]);
  return buildWork({
    id,
    title,
    physicalPath: `/lib/${id}`,
    totalDurationSec: 60,
    defaultPlaylistId: playlist.id,
    playlists: [playlist],
  });
}

function installApi(total = WORKS_DEFAULT_PAGE_SIZE + 50) {
  const worksById = new Map<string, WorkListItem>();
  const detailsById = new Map<string, Work>();

  const api = mockApi({
    "GET /api/scan/diagnostics": buildScanDiagnostics(),
    [FOLDER_WORKS_ROUTE]: ({ body }) => {
      const page = (body as WorksBody).page;
      const pageSize = WORKS_DEFAULT_PAGE_SIZE;
      const start = (page - 1) * pageSize;
      const count = Math.max(0, Math.min(pageSize, total - start));
      const items: WorkListItem[] = Array.from({ length: count }, (_, i) => {
        const id = `p${page}-w${i + 1}`;
        if (!worksById.has(id)) worksById.set(id, makeWorkListItem(id));
        return worksById.get(id)!;
      });
      return buildWorksPage(items, { total });
    },
    "PATCH /api/works/:id/bookmark": ({ params, body }) => {
      const id = params.id!;
      const { bookmarked } = body as { bookmarked: boolean };
      const current = detailsById.get(id) ?? makeWorkDetail(id);
      const updated = { ...current, bookmarked };
      detailsById.set(id, updated);
      const listItem = worksById.get(id) ?? makeWorkListItem(id, updated.title);
      listItem.bookmarked = bookmarked;
      worksById.set(id, listItem);
      return { bookmarked };
    },
    "PATCH /api/works/:id": ({ params, body }) => {
      const id = params.id!;
      const patch = body as Record<string, unknown>;
      const current = detailsById.get(id) ?? makeWorkDetail(id);
      const updated: Work = {
        ...current,
        ...(patch.title !== undefined ? { title: patch.title as string } : {}),
        ...(patch.tags !== undefined ? { tags: nts(patch.tags as string[]) } : {}),
        ...(patch.urls !== undefined ? { urls: patch.urls as Work["urls"] } : {}),
      };
      detailsById.set(id, updated);
      const listItem = makeWorkListItem(id, updated.title);
      listItem.bookmarked = updated.bookmarked;
      worksById.set(id, listItem);
      return buildWorkSourceMutationResult(buildWorkEditSnapshotOf(updated, "revision-2"));
    },
    "GET /api/works/:id": ({ params }) => {
      const id = params.id!;
      const detail = detailsById.get(id) ?? makeWorkDetail(id);
      if (!detailsById.has(id)) detailsById.set(id, detail);
      return detail;
    },
    "GET /api/tag-prefixes": [],
    "GET /api/tags": [],
    "GET /api/settings": buildSettings({ rootFolder: "/lib" }),
  });

  return { api, worksById, detailsById };
}

/** 作品一覧の取得。ライブラリ全体の件数を数える limit=1 の呼び出しは含めない */
function worksCalls(api: ApiMock): ApiRequest[] {
  return api.requestsTo(FOLDER_WORKS_ROUTE).filter((request) => bodyOf(request).limit !== 1);
}

function renderLibraryHooks(nav: Scenario, options?: { queryClient?: QueryClient }) {
  const queryClient = options?.queryClient ?? createTestQueryClient({ staleTime: Infinity });
  queryClient.setQueryData(SETTINGS_QUERY_KEYS.all(), buildSettings({ rootFolder: "/lib" }));
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(
      QueryClientProvider,
      { client: queryClient },
      createElement(
        JotaiProvider,
        { store: createStore() },
        createElement(Suspense, { fallback: null }, children),
      ),
    );
  const hook = renderHook(
    () => {
      if (nav.view.kind !== "works") throw new Error("作品一覧のビューが必要です");
      const works = useSuspenseLibraryWorks(nav.view, "");
      const supporting = useLibrarySupportingQueries(nav.view, "");
      const selectedWork = useQuery(workDetailQueryOptions(nav.selectedWorkId)).data ?? null;
      const patchMutation = usePatchWorkSourceMutation();
      const bookmarkMutation = useLibraryBookmarkMutation(nav.view, "");
      return { ...works, ...supporting, selectedWork, patchMutation, bookmarkMutation };
    },
    { wrapper },
  );
  return { ...hook, queryClient };
}

describe("作品 PATCH 後の一覧キャッシュ同期", () => {
  let api: ApiMock;
  let detailsById: Map<string, Work>;

  beforeEach(() => {
    const mock = installApi();
    api = mock.api;
    detailsById = mock.detailsById;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("タイトル変更後は閲覧一覧を invalidate して再フェッチし、新しいタイトルが出る", async () => {
    const { result } = renderLibraryHooks(baseNav);

    await waitFor(() => expect(result.current.works).toHaveLength(WORKS_DEFAULT_PAGE_SIZE));

    await act(async () => {
      await result.current.fetchNextPage();
    });

    await waitFor(() => expect(result.current.works).toHaveLength(WORKS_DEFAULT_PAGE_SIZE + 50));

    const worksCallsBeforePatch = worksCalls(api).length;

    await act(async () => {
      await result.current.patchMutation.mutateAsync({
        workId: "p1-w1",
        sourceRevision: "revision-1",
        title: "更新後タイトル",
      });
    });

    await waitFor(() => {
      expect(worksCalls(api).length).toBeGreaterThan(worksCallsBeforePatch);
    });
    await waitFor(() => {
      expect(result.current.works.find((w) => w.id === "p1-w1")?.title).toBe("更新後タイトル");
    });
    await waitFor(() => {
      expect(result.current.selectedWork?.title).toBe("更新後タイトル");
    });
  });

  it("ブックマークPATCH後もresumeはサーバーの最新値へ差し替わらずキャッシュ側を維持する（resumeはPATCHと別経路のため）", async () => {
    const { result } = renderLibraryHooks(baseNav);

    await waitFor(() => expect(result.current.selectedWork).not.toBeNull());
    expect(result.current.selectedWork?.resume).toBeNull();

    // 実際の再生中は POST /works/:id/resume の周期保存でサーバー側 resume だけが
    // 進む（クライアントキャッシュへは同期されない）。ここではその状況を、
    // 次回PATCHレスポンスに含まれる detailsById の resume を直接書き換えて模す。
    const driftedResume = {
      playlistId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      trackId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      offsetSec: 5025,
    };
    const currentDetail = detailsById.get("p1-w1") ?? makeWorkDetail("p1-w1");
    detailsById.set("p1-w1", { ...currentDetail, resume: driftedResume });

    await act(async () => {
      await result.current.bookmarkMutation.mutateAsync({
        workId: "p1-w1",
        bookmarked: true,
      });
    });

    await waitFor(() => expect(result.current.selectedWork?.bookmarked).toBe(true));
    // bookmarked（PATCHが実際に指定したフィールド）は反映されるが、PATCHが
    // 触れていない resume はドリフトを取り込まずクライアントキャッシュの値を維持する
    expect(result.current.selectedWork?.resume).toBeNull();
  });

  it("ブックマーク解除（「すべて」）では非表示 fav キャッシュが stale 化されネットワークは発火しない", async () => {
    const queryClient = createTestQueryClient({ staleTime: Infinity });
    const favKey = folderListKey("fav");
    const favWork = makeWorkListItem("p1-w1");
    favWork.bookmarked = true;
    queryClient.setQueryData(favKey, {
      pages: [{ items: [favWork], total: 1 }],
      pageParams: [{ page: 1 }],
    });

    const { result } = renderLibraryHooks(baseNav, { queryClient });

    await waitFor(() => expect(result.current.works).toHaveLength(WORKS_DEFAULT_PAGE_SIZE));

    const worksCallsBeforePatch = worksCalls(api).length;

    await act(async () => {
      await result.current.bookmarkMutation.mutateAsync({
        workId: "p1-w1",
        bookmarked: false,
      });
    });

    expect(worksCalls(api).length).toBe(worksCallsBeforePatch);
    expect(worksCalls(api).some(isFavRequest)).toBe(false);

    const favQuery = queryClient.getQueryCache().find({ queryKey: favKey });
    expect(favQuery?.isStale()).toBe(true);
    expect(favQuery?.state.data).toMatchObject({
      pages: [{ items: [{ id: "p1-w1", bookmarked: true }] }],
    });

    await waitFor(() => {
      expect(result.current.works.find((w) => w.id === "p1-w1")?.bookmarked).toBe(false);
    });
  });

  it("ブックマーク変更（お気に入りのスマートフォルダー）ではアクティブ一覧のみ reset され非表示キャッシュは消えない", async () => {
    const queryClient = createTestQueryClient({ staleTime: Infinity });
    const allKey = folderListKey("all");
    const allMarker = makeWorkListItem("all-marker");
    queryClient.setQueryData(allKey, {
      pages: [{ items: [allMarker], total: 1 }],
      pageParams: [{ page: 1 }],
    });

    const nav = buildScenario({ folderId: "fav", selectedWorkId: "p1-w1" });
    const { result } = renderLibraryHooks(nav, { queryClient });

    await waitFor(() => expect(result.current.works).toHaveLength(WORKS_DEFAULT_PAGE_SIZE));

    const worksCallsBeforePatch = worksCalls(api).length;

    await act(async () => {
      await result.current.bookmarkMutation.mutateAsync({
        workId: "p1-w1",
        bookmarked: false,
      });
    });

    await waitFor(() => expect(worksCalls(api).length).toBeGreaterThan(worksCallsBeforePatch));
    expect(
      worksCalls(api).some((request) => isFavRequest(request) && bodyOf(request).page === 1),
    ).toBe(true);
    expect(worksCalls(api).some((request) => !isFavRequest(request))).toBe(false);

    const allQuery = queryClient.getQueryCache().find({ queryKey: allKey, exact: true });
    expect(allQuery?.state.data).toMatchObject({
      pages: [{ items: [{ id: "all-marker" }] }],
    });
  });
});
