import { createElement, type ReactNode } from "react";
import { parseKeyword } from "@mimimilli/shared";
import { queryOf, tagsQuery } from "../helpers/queries";
import { act, renderHook, waitFor } from "@testing-library/react";
import { Provider as JotaiProvider, createStore } from "jotai";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { libraryRouteAtom } from "../../src/entities/library/model/navigationAtoms";
import { LibraryNavigationProvider } from "../../src/entities/library/ui/LibraryNavigationProvider";
import {
  useLibraryActions,
  useLibraryViewState,
} from "../../src/entities/library/model/libraryNavigationHooks";
import { apiError, mockApi } from "../helpers/api";
import { createSmartFolderQueryClient, defaultSmartFolders } from "../helpers/smartFolders";
import { seedLibraryRoute } from "../helpers/route";
import { nt } from "../helpers/tag";
import { createTestQueryClient } from "../helpers/render";

function useNavigation() {
  return { ...useLibraryViewState(), ...useLibraryActions() };
}

function wrapperOf(queryClient: QueryClient, store = createStore()) {
  return ({ children }: { children: ReactNode }) =>
    createElement(
      QueryClientProvider,
      { client: queryClient },
      createElement(
        JotaiProvider,
        { store },
        createElement(LibraryNavigationProvider, null, children),
      ),
    );
}

function setup(patch: Parameters<typeof seedLibraryRoute>[1]) {
  mockApi({ "GET /api/smart-folders": defaultSmartFolders() });
  const store = createStore();
  seedLibraryRoute(store, patch);
  const queryClient = createSmartFolderQueryClient();
  return {
    store,
    ...renderHook(() => useNavigation(), { wrapper: wrapperOf(queryClient, store) }),
  };
}

describe("LibraryNavigationProvider", () => {
  it("一覧の取得に失敗したら、サーバーの文言を持って error になる", async () => {
    mockApi({
      "GET /api/smart-folders": () =>
        apiError(500, "internal", "保存済みの行を読めません。ID: sf-x"),
    });
    const queryClient = createTestQueryClient();
    const { result } = renderHook(() => useNavigation(), { wrapper: wrapperOf(queryClient) });

    await waitFor(() => expect(result.current.foldersStatus).toBe("error"));
    expect(result.current).toMatchObject({ foldersError: "保存済みの行を読めません。ID: sf-x" });
  });

  it("取得に成功したあとの再取得が失敗したら、前の一覧が残っていても error になり、サーバーの文言を持つ", async () => {
    let fail = false;
    mockApi({
      "GET /api/smart-folders": () =>
        fail
          ? apiError(500, "internal", "保存済みの行を読めません。ID: sf-x")
          : defaultSmartFolders(),
    });
    const queryClient = createTestQueryClient();
    const { result } = renderHook(() => useNavigation(), { wrapper: wrapperOf(queryClient) });
    await waitFor(() => expect(result.current.foldersStatus).toBe("ready"));

    fail = true;
    await act(() => queryClient.invalidateQueries({ queryKey: ["smartFolders"], exact: true }));

    await waitFor(() => expect(result.current.foldersStatus).toBe("error"));
    expect(result.current).toMatchObject({ foldersError: "保存済みの行を読めません。ID: sf-x" });
  });

  it("取得に成功したあとの再取得がサーバーに届かない失敗なら、前の一覧を残して ready のまま", async () => {
    let fail = false;
    mockApi({
      "GET /api/smart-folders": () =>
        fail ? Promise.reject(new TypeError("network")) : defaultSmartFolders(),
    });
    const queryClient = createTestQueryClient();
    const { result } = renderHook(() => useNavigation(), { wrapper: wrapperOf(queryClient) });
    await waitFor(() => expect(result.current.foldersStatus).toBe("ready"));

    fail = true;
    await act(() => queryClient.invalidateQueries({ queryKey: ["smartFolders"], exact: true }));

    await waitFor(() => expect(queryClient.getQueryState(["smartFolders"])?.status).toBe("error"));
    expect(result.current.foldersStatus).toBe("ready");
  });

  it("存在しないスマートフォルダーを指す route は、一覧が揃ったら「すべて」へ正規化する。チップ・検索語・並びは保つ", async () => {
    const { store, result } = setup({
      folderId: "sf-gone",
      group: "x",
      query: queryOf({ tags: [nt("ASMR")], q: "藤田" }),
      sort: "title-asc",
    });

    await waitFor(() => expect(store.get(libraryRouteAtom).folderId).toBe("all"));

    expect(store.get(libraryRouteAtom)).toMatchObject({
      group: null,
      query: queryOf({ tags: ["ASMR"], q: "藤田" }),
      sort: "title-asc",
    });
    expect(result.current.foldersStatus).toBe("ready");
  });

  it("同じ folderId のまま、グループ分けの無いフォルダーへ group 付きの route が戻ってきたら group を落とす", async () => {
    const { store, result } = setup({ folderId: "fav" });
    await waitFor(() => expect(result.current.foldersStatus).toBe("ready"));

    act(() => seedLibraryRoute(store, { group: "x" }));

    await waitFor(() => expect(store.get(libraryRouteAtom).group).toBeNull());
  });

  it("存在するスマートフォルダーの route は動かさない", async () => {
    const { store, result } = setup({ folderId: "fav" });
    await waitFor(() => expect(result.current.foldersStatus).toBe("ready"));
    expect(store.get(libraryRouteAtom).folderId).toBe("fav");
  });

  it("再描画を待たない連続操作でも、先に積んだチップが消えない", async () => {
    const { store, result } = setup({ folderId: "all" });
    await waitFor(() => expect(result.current.foldersStatus).toBe("ready"));
    const before = result.current;

    act(() => {
      before.clickTag(nt("cv/藤田茜"), { ctrlKey: false, metaKey: false });
      before.placeTag({ kind: "tag", tag: nt("cv/霧島レイ") }, "all");
    });

    expect(store.get(libraryRouteAtom).query).toEqual(tagsQuery(["cv/藤田茜", "cv/霧島レイ"]));
  });

  it("操作の参照は view が変わっても変わらず、呼ばれた時点の最新の view を読む", async () => {
    const { store, result } = setup({ folderId: "all" });
    await waitFor(() => expect(result.current.foldersStatus).toBe("ready"));
    const before = result.current;

    act(() => result.current.openFolder("fav"));
    await waitFor(() => expect(store.get(libraryRouteAtom).folderId).toBe("fav"));

    expect(result.current.placeTag).toBe(before.placeTag);
    expect(result.current.narrowByKeyword).toBe(before.narrowByKeyword);
    expect(result.current.backToValueList).toBe(before.backToValueList);

    act(() => {
      before.narrowByKeyword(parseKeyword("藤田"));
    });
    expect(store.get(libraryRouteAtom)).toMatchObject({ folderId: "fav" });
    expect(store.get(libraryRouteAtom).query?.keyword).toEqual([{ text: "藤田", exclude: false }]);
  });
});
