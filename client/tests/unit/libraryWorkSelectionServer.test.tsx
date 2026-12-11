// サーバーの結果（スマートフォルダーの定義）を受けて、作品の選択を route の補正で合わせる（ADR-0045）。
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { Provider as JotaiProvider, createStore } from "jotai";
import { QueryClientProvider } from "@tanstack/react-query";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { clearResizeObservers, flushAllResizeObservers, mockElementSize } from "./setup";
import LibraryView from "../../src/features/library/ui/LibraryView";
import { WorkBulkActionsProvider } from "../../src/widgets/work-list/ui/WorkBulkActionsProvider";
import { LibraryNavigationProvider } from "../../src/entities/library/ui/LibraryNavigationProvider";
import { selectLibraryWorksAtom } from "../../src/entities/library/model/navigationActions";
import { libraryRouteAtom } from "../../src/entities/library/model/navigationAtoms";
import { toggleWork, singleWorkSelection } from "../../src/entities/library/workSelection";
import { SMART_FOLDER_QUERY_KEYS } from "../../src/entities/smart-folder/queryKeys";
import { mockApi } from "../helpers/api";
import { appShellRoutes } from "../helpers/appShellApi";
import { buildWorkListItem, buildWorksPage } from "../helpers/builders";
import { seedLibraryRoute } from "../helpers/route";
import {
  buildSmartFolder,
  createSmartFolderQueryClient,
  defaultSmartFolders,
} from "../helpers/smartFolders";

vi.mock(import("../../src/entities/player/model/usePlayWork"), () => ({
  usePlayWork: () => ({
    playWork: vi.fn(),
    resumeWork: vi.fn(),
    playTrack: vi.fn(),
    enqueueWorks: vi.fn(),
    enqueueTrack: vi.fn(),
    playFiles: vi.fn(),
  }),
}));

const sizeMock = mockElementSize(800, 600);

afterEach(() => {
  cleanup();
  clearResizeObservers();
});
afterAll(() => sizeMock.restore());

const flushLayout = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    flushAllResizeObservers({ width: 800, height: 600 });
  });

const works = ["a", "b", "c"].map((id) => buildWorkListItem({ id, title: `作品${id}` }));

describe("スマートフォルダーの定義がグループ分けに変わったとき", () => {
  it("別のクライアントで未グループのフォルダーがグループ付きになり値一覧へ替わったら、保持した複数選択を外し、グループを外しても戻らない", async () => {
    let folders = defaultSmartFolders();
    mockApi(
      appShellRoutes({
        "GET /api/smart-folders": () => folders,
        "POST /api/library/works": () => buildWorksPage(works),
        "POST /api/library/work-ids": () => ({
          ids: works.map((work) => work.id),
          bookmarkedIds: [],
        }),
        "POST /api/library/groups": [],
        "GET /api/works/:id": () => ({}),
      }),
    );
    const store = createStore();
    seedLibraryRoute(store, { folderId: "fav" });
    const queryClient = createSmartFolderQueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <JotaiProvider store={store}>
          <WorkBulkActionsProvider>
            <LibraryNavigationProvider>
              <LibraryView dockedBarActive={false} />
            </LibraryNavigationProvider>
          </WorkBulkActionsProvider>
        </JotaiProvider>
      </QueryClientProvider>,
    );
    await screen.findAllByRole("button", { name: /を選択/ });
    await flushLayout();
    act(() => store.set(selectLibraryWorksAtom, toggleWork(singleWorkSelection("a"), "b")));
    expect(store.get(libraryRouteAtom).workSelection).not.toBeNull();

    folders = folders.map((folder) =>
      folder.id === "fav"
        ? buildSmartFolder({
            ...folder,
            groupBy: { kind: "prefix", prefix: "cv" },
            groupSort: "count-desc",
          })
        : folder,
    );
    await act(() =>
      queryClient.invalidateQueries({ queryKey: SMART_FOLDER_QUERY_KEYS.all(), exact: true }),
    );

    await waitFor(() => expect(store.get(libraryRouteAtom).workSelection).toBeNull());

    folders = defaultSmartFolders();
    await act(() =>
      queryClient.invalidateQueries({ queryKey: SMART_FOLDER_QUERY_KEYS.all(), exact: true }),
    );
    await screen.findAllByRole("button", { name: /を選択/ });
    expect(store.get(libraryRouteAtom).workSelection).toBeNull();
  });
});
