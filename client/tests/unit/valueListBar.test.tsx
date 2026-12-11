// 値一覧の上のバー（ADR-0049）。バーの条件が値と件数に効き、値を選んで戻っても残る。
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider as JotaiProvider, createStore } from "jotai";
import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { japaneseSortKey } from "@mimimilli/shared";
import LibraryView from "../../src/features/library/ui/LibraryView";
import { WorkBulkActionsProvider } from "../../src/widgets/work-list/ui/WorkBulkActionsProvider";
import { LibraryNavigationProvider } from "../../src/entities/library/ui/LibraryNavigationProvider";
import { libraryRouteAtom } from "../../src/entities/library/model/navigationAtoms";
import { groupsQueryOf, mockApi } from "../helpers/api";
import { appShellRoutes } from "../helpers/appShellApi";
import { buildGroupValueItem, buildWorkListItem, buildWorksPage } from "../helpers/builders";
import { seedLibraryRoute } from "../helpers/route";
import { createSmartFolderQueryClient } from "../helpers/smartFolders";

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

afterEach(cleanup);

const cv = (value: string, count: number) =>
  buildGroupValueItem({ value, sortKey: japaneseSortKey(value), count });

function renderValueList() {
  const api = mockApi(
    appShellRoutes({
      "POST /api/library/works": () =>
        buildWorksPage([buildWorkListItem({ id: "a", title: "作品a" })]),
      "POST /api/library/groups": (request) => {
        const groupBy = groupsQueryOf(request).groupBy;
        return groupBy === "tag"
          ? {
              items: [buildGroupValueItem({ value: "asmr", sortKey: "asmr", count: 5 })],
              paths: [],
            }
          : [cv("藤田茜", 3), cv("霧島レイ", 2)];
      },
    }),
  );
  const store = createStore();
  seedLibraryRoute(store, { folderId: "by-cv", group: null });
  render(
    <QueryClientProvider client={createSmartFolderQueryClient()}>
      <JotaiProvider store={store}>
        <WorkBulkActionsProvider>
          <LibraryNavigationProvider>
            <LibraryView dockedBarActive={false} />
          </LibraryNavigationProvider>
        </WorkBulkActionsProvider>
      </JotaiProvider>
    </QueryClientProvider>,
  );
  return { api, store };
}

// Ark の Combobox は、描画より速い連打（遅延 0）で文字を落とす。打鍵に間を置く
const typeSlowly = (text: string) =>
  userEvent.setup({ delay: 20 }).type(screen.getByPlaceholderText("タグ名（-付きで NOT）"), text);

const cvRequests = (api: ReturnType<typeof renderValueList>["api"]) =>
  api
    .requestsTo("POST /api/library/groups")
    .map(groupsQueryOf)
    .filter((query) => query.groupBy === "prefix:cv");

describe("値一覧の上のバー", () => {
  it("バーにタグを足すと、値一覧の取得にそのタグが入る（値と件数が絞られる）。足す前は入らない", async () => {
    const { api } = renderValueList();
    await screen.findByRole("button", { name: "＋タグ" });
    await waitFor(() => expect(cvRequests(api)).toHaveLength(1));
    expect(cvRequests(api)[0]).not.toHaveProperty("tags");

    await userEvent.click(screen.getByRole("button", { name: "＋タグ" }));
    await typeSlowly("asmr");
    await screen.findByRole("option", { name: /asmr/ });
    await userEvent.keyboard("{Enter}");

    await waitFor(() => expect(cvRequests(api).at(-1)).toMatchObject({ tags: ["asmr"] }));
  });

  it("値を選んで作品一覧へ進み、値一覧へ戻っても、バーの条件が残る", async () => {
    const { api, store } = renderValueList();
    await screen.findByRole("button", { name: "＋タグ" });
    await userEvent.click(screen.getByRole("button", { name: "＋タグ" }));
    await typeSlowly("asmr");
    await screen.findByRole("option", { name: /asmr/ });
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(cvRequests(api).at(-1)).toMatchObject({ tags: ["asmr"] }));
    const query = store.get(libraryRouteAtom).query;

    act(() => seedLibraryRoute(store, { group: "藤田茜" }));
    await screen.findByRole("button", { name: /^cv\/藤田茜（兄弟/ });
    expect(store.get(libraryRouteAtom).query).toEqual(query);

    await userEvent.click(screen.getByRole("button", { name: "値一覧へ戻る" }));
    await waitFor(() => expect(store.get(libraryRouteAtom).group).toBeNull());
    expect(store.get(libraryRouteAtom).query).toEqual(query);
    expect(await screen.findByRole("button", { name: "asmrを解除" })).toBeInTheDocument();
  });
});
