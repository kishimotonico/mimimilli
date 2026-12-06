// 作品一覧の件数と0件状態は、表示している一覧と同じキーのキャッシュから導く（TASK-560）。
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider as JotaiProvider, createStore } from "jotai";
import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import LibraryView from "../../src/features/library/ui/LibraryView";
import { LibraryBulkActionsProvider } from "../../src/features/library/ui/LibraryBulkActionsProvider";
import { LibraryNavigationProvider } from "../../src/entities/library/model/LibraryNavigationProvider";
import { useLibraryActions } from "../../src/entities/library/model/useLibraryNavigation";
import { openLibraryFolderAtom } from "../../src/entities/library/model/navigationActions";
import { useSmartFolderEditor } from "../../src/features/library/model/useSmartFolderEditor";
import { libraryRouteAtom } from "../../src/entities/library/model/navigationAtoms";
import { apiError, mockApi, type ApiRoutes } from "../helpers/api";
import { appShellRoutes } from "../helpers/appShellApi";
import { buildWork, buildWorkListItem, buildWorksPage } from "../helpers/builders";
import { seedLibraryRoute } from "../helpers/route";
import { buildSmartFolder, createSmartFolderQueryClient } from "../helpers/smartFolders";
import { nts } from "../helpers/tag";

vi.mock("../../src/entities/player/model/usePlayWork", () => ({
  usePlayWork: () => ({ playWork: vi.fn(), resumeWork: vi.fn() }),
}));

vi.mock("../../src/features/library/ui/preview/WorkPanePatchScope", () => ({
  WorkPanePatchScope: () => null,
}));

afterEach(cleanup);

const page = (total: number, count = Math.min(total, 2)) =>
  buildWorksPage(
    Array.from({ length: count }, (_, i) => buildWorkListItem({ id: `w${i}`, title: `作品${i}` })),
    { total },
  );

function Controls() {
  const { openFolder } = useLibraryActions();
  const editor = useSmartFolderEditor();
  return (
    <>
      <button type="button" onClick={() => openFolder("fav")}>
        お気に入りへ
      </button>
      <button
        type="button"
        onClick={() =>
          void editor.create({
            name: "お気に入り",
            condition: { type: "and", children: [] },
            sort: null,
            groupBy: null,
            groupSort: null,
          })
        }
      >
        作り直す
      </button>
    </>
  );
}

function setup(
  works: (folderId: string) => unknown,
  library: Parameters<typeof seedLibraryRoute>[1] = {},
  routes: ApiRoutes = {},
) {
  const api = mockApi(
    appShellRoutes({
      "GET /api/smart-folders/:id/works": ({ params }) => works(params.id ?? ""),
      ...routes,
    }),
  );
  const store = createStore();
  seedLibraryRoute(store, { folderId: "all", ...library });
  const queryClient = createSmartFolderQueryClient();
  render(
    <QueryClientProvider client={queryClient}>
      <JotaiProvider store={store}>
        <LibraryBulkActionsProvider>
          <LibraryNavigationProvider>
            <Controls />
            <LibraryView dockedBarActive={false} />
          </LibraryNavigationProvider>
        </LibraryBulkActionsProvider>
      </JotaiProvider>
    </QueryClientProvider>,
  );
  return { api, store, queryClient };
}

describe("作品一覧の件数", () => {
  it("取得できた一覧の総数を出す", async () => {
    setup(() => page(248));
    expect(await screen.findByText("248 件")).toBeInTheDocument();
  });

  it("操作の transition の間は前の一覧の件数を出し続け、一覧が揃ったら替える", async () => {
    let release: (value: unknown) => void = () => {};
    setup((folderId) =>
      folderId === "fav" ? new Promise((resolve) => (release = resolve)) : page(248),
    );
    await screen.findByText("248 件");

    await userEvent.click(screen.getByRole("button", { name: "お気に入りへ" }));

    expect(screen.getByText("248 件")).toBeInTheDocument();
    await act(async () => release(page(12)));
    expect(await screen.findByText("12 件")).toBeInTheDocument();
    expect(screen.queryByText("248 件")).toBeNull();
  });

  it("transition の外で別の一覧を取るときは、取れるまで件数を出さない", async () => {
    let release: (value: unknown) => void = () => {};
    const { store } = setup((folderId) =>
      folderId === "fav" ? new Promise((resolve) => (release = resolve)) : page(248),
    );
    await screen.findByText("248 件");

    act(() => store.set(openLibraryFolderAtom, "fav"));

    await waitFor(() => expect(screen.queryByText("248 件")).toBeNull());
    await act(async () => release(page(12)));
    expect(await screen.findByText("12 件")).toBeInTheDocument();
  });

  it("取得に失敗したら件数を出さない", async () => {
    setup(() => apiError(500, "internal", "失敗"));
    await screen.findByRole("button", { name: "再試行" });
    expect(screen.queryByText(/\d+ 件$/)).toBeNull();
  });

  it("同じ ID でスマートフォルダーを作り直すと、捨てた一覧のキャッシュではなく取り直した件数を出す", async () => {
    let total = 5;
    setup(
      () => page(total),
      { folderId: "fav" },
      {
        "POST /api/smart-folders": () =>
          buildSmartFolder({ id: "fav", name: "お気に入り", position: 1 }),
      },
    );
    await screen.findByText("5 件");

    total = 9;
    await userEvent.click(screen.getByRole("button", { name: "作り直す" }));

    expect(await screen.findByText("9 件")).toBeInTheDocument();
  });
});

describe("作品一覧の0件状態", () => {
  it("絞り込みで0件になったら選択中の作品を外す", async () => {
    const { store } = setup(
      () => page(0, 0),
      { selectedTags: nts(["ASMR"]), selectedWorkId: "w1" },
      { "GET /api/works/:id": () => buildWork({ id: "w1" }) },
    );

    await screen.findByText("選択中の絞り込みに一致する作品はありません");
    await waitFor(() => expect(store.get(libraryRouteAtom).selectedWorkId).toBeNull());
  });

  it("絞り込みが無い0件では選択中の作品を外さない", async () => {
    const { store } = setup(
      () => page(0, 0),
      { selectedWorkId: "w1" },
      { "GET /api/works/:id": () => buildWork({ id: "w1" }) },
    );

    await screen.findByText("作品が見つかりません");
    expect(store.get(libraryRouteAtom).selectedWorkId).toBe("w1");
  });
});
