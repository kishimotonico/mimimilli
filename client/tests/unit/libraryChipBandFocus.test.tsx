// 値一覧と作品一覧が切り替わっても、常設のチップ列（「＋タグ」）の DOM は作り直されず、フォーカスが残る。
import { act, cleanup, render, screen } from "@testing-library/react";
import { Provider as JotaiProvider, createStore } from "jotai";
import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import LibraryView from "../../src/features/library/ui/LibraryView";
import { WorkBulkActionsProvider } from "../../src/widgets/work-list/ui/WorkBulkActionsProvider";
import { LibraryNavigationProvider } from "../../src/entities/library/ui/LibraryNavigationProvider";
import { mockApi } from "../helpers/api";
import { appShellRoutes } from "../helpers/appShellApi";
import { buildWorkListItem, buildWorksPage } from "../helpers/builders";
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

describe("チップ列の DOM", () => {
  it("作品一覧で「＋タグ」にフォーカスして値一覧へ戻っても、同じボタンにフォーカスが残る", async () => {
    mockApi(
      appShellRoutes({
        "POST /api/library/works": () =>
          buildWorksPage([buildWorkListItem({ id: "a", title: "作品a" })]),
        "POST /api/library/groups": [],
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
    const addButton = () => screen.getByRole("button", { name: /＋タグ/ });
    await screen.findByRole("button", { name: /＋タグ/ });
    const valueListButton = addButton();

    act(() => seedLibraryRoute(store, { group: "藤田茜" }));
    await screen.findByRole("button", { name: /＋タグ/ });
    const worksButton = addButton();
    expect(worksButton).toBe(valueListButton);
    worksButton.focus();

    act(() => seedLibraryRoute(store, { group: null }));
    await screen.findByRole("button", { name: /＋タグ/ });

    expect(addButton()).toBe(worksButton);
    expect(worksButton.isConnected).toBe(true);
    expect(document.activeElement).toBe(worksButton);
  });
});
