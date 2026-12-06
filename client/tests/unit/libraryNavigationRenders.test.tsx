// 作品の選択・検索語の入力で、ナビゲーションの状態を読む部品が描き直される範囲（TASK-560）。
import { act, Profiler, type ReactNode } from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { Provider as JotaiProvider, createStore } from "jotai";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import TopBar from "../../src/app/ui/TopBar";
import LibraryBreadcrumbs from "../../src/features/library/ui/LibraryBreadcrumbs";
import LibraryGridControls from "../../src/features/library/ui/LibraryGridControls";
import LibrarySortMenu from "../../src/features/library/ui/LibrarySortMenu";
import { libraryRouteAtom } from "../../src/entities/library/model/navigationAtoms";
import LibrarySidebarSection from "../../src/features/library/ui/LibrarySidebarSection";
import { LibraryNavigationProvider } from "../../src/entities/library/model/LibraryNavigationProvider";
import {
  openLibraryFolderAtom,
  selectLibraryWorksAtom,
  setLibrarySearchQueryAtom,
} from "../../src/entities/library/model/navigationActions";
import {
  EMPTY_WORK_SELECTION,
  singleWorkSelection,
  toggleWork,
} from "../../src/entities/library/workSelection";
import { mockApi } from "../helpers/api";
import { appShellRoutes } from "../helpers/appShellApi";
import { seedLibraryRoute } from "../helpers/route";
import { seedSmartFolders } from "../helpers/smartFolders";

vi.mock(import("../../src/widgets/work-list/ui/WorkBulkActionsProvider"), () => ({
  useWorkBulkActions: () => ({ setBookmark: vi.fn(), addTag: vi.fn(), unregister: vi.fn() }),
}));

afterEach(cleanup);

const PARTS = ["topBar", "sidebar", "breadcrumbs", "gridControls", "sortMenu"] as const;
type Part = (typeof PARTS)[number];

async function renderParts() {
  mockApi(appShellRoutes());
  const store = createStore();
  seedLibraryRoute(store, { folderId: "fav" });
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Number.POSITIVE_INFINITY } },
  });
  seedSmartFolders(queryClient);
  const renders = Object.fromEntries(PARTS.map((part) => [part, 0])) as Record<Part, number>;
  const profiled = (part: Part, children: ReactNode) => (
    <Profiler
      id={part}
      onRender={() => {
        renders[part] += 1;
      }}
    >
      {children}
    </Profiler>
  );
  render(
    <QueryClientProvider client={queryClient}>
      <JotaiProvider store={store}>
        <LibraryNavigationProvider>
          {profiled("topBar", <TopBar />)}
          {profiled("sidebar", <LibrarySidebarSection />)}
          {profiled("breadcrumbs", <LibraryBreadcrumbs />)}
          {profiled("gridControls", <LibraryGridControls />)}
          {profiled("sortMenu", <LibrarySortMenu />)}
        </LibraryNavigationProvider>
      </JotaiProvider>
    </QueryClientProvider>,
  );
  await screen.findAllByRole("button", { name: "お気に入り" });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  const reset = () => PARTS.forEach((part) => (renders[part] = 0));
  reset();
  return { store, renders, reset };
}

describe("ライブラリのナビゲーションの購読範囲", () => {
  it("作品を選んでも、トップバー・サイドバー・パンくず・グリッド操作は描き直されない", async () => {
    const { store, renders } = await renderParts();

    const route = () => store.get(libraryRouteAtom);

    act(() => store.set(selectLibraryWorksAtom, singleWorkSelection("w1")));
    expect(route().selectedWorkId).toBe("w1");
    act(() => store.set(selectLibraryWorksAtom, singleWorkSelection("w2")));
    expect(route().selectedWorkId).toBe("w2");
    act(() => store.set(selectLibraryWorksAtom, toggleWork(singleWorkSelection("w2"), "w3")));
    expect(route().selectedWorkId).toBeNull();
    expect(route().multiWorkSelection?.ids.size).toBe(2);
    act(() => store.set(selectLibraryWorksAtom, EMPTY_WORK_SELECTION));
    expect(route().multiWorkSelection).toBeNull();

    expect(renders).toEqual({
      topBar: 0,
      sidebar: 0,
      breadcrumbs: 0,
      gridControls: 0,
      sortMenu: 0,
    });
  });

  it("検索語を打っても、サイドバーは絞り込みの有無が切り替わるときだけ、パンくずとグリッド操作は描き直されない", async () => {
    const { store, renders, reset } = await renderParts();

    act(() => store.set(setLibrarySearchQueryAtom, "雨"));
    expect(renders.sidebar).toBe(1);
    reset();

    act(() => store.set(setLibrarySearchQueryAtom, "雨音"));
    act(() => store.set(setLibrarySearchQueryAtom, "雨音の"));

    expect(store.get(libraryRouteAtom).q).toBe("雨音の");
    expect(renders.sidebar).toBe(0);
    expect(renders.breadcrumbs).toBe(0);
    expect(renders.gridControls).toBe(0);
    expect(renders.sortMenu).toBe(0);
  });

  it("スマートフォルダーを開き直すと、その名前をパンくずに出す", async () => {
    const { store } = await renderParts();

    act(() => store.set(openLibraryFolderAtom, "recent"));

    await waitFor(() =>
      expect(screen.getAllByRole("button", { name: "最近再生" }).length).toBeGreaterThan(0),
    );
  });
});
