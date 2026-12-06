// 作品ページの作品が404なら置き換えでライブラリへ戻り、5xx では留まる。
import { render, waitFor } from "@testing-library/react";
import { Provider as JotaiProvider, createStore } from "jotai";
import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { appRouteAtom } from "../../src/entities/navigation/model/appRouteStore";
import WorkPageView from "../../src/features/work-page/ui/WorkPageView";
import { apiError, mockApi } from "../helpers/api";
import { settle } from "../helpers/settle";
import { seedAppMode } from "../helpers/route";
import { createTestQueryClient } from "../helpers/render";

vi.mock("../../src/entities/library/model/libraryNavigationHooks", () => ({
  useLibraryActions: () => ({ clickTag: vi.fn() }),
  useLibraryView: () => null,
}));
vi.mock("../../src/entities/library/model/useLibraryBookmarkMutation", () => ({
  useLibraryBookmarkMutation: () => ({}),
}));

const KEY = "GET /api/works/:id";

function renderPage(reply: Response) {
  const api = mockApi({ [KEY]: () => reply, "GET /api/tags": [] });
  const store = createStore();
  seedAppMode(store, { workPage: "work-a" });
  const queryClient = createTestQueryClient();
  render(
    <QueryClientProvider client={queryClient}>
      <JotaiProvider store={store}>
        <WorkPageView />
      </JotaiProvider>
    </QueryClientProvider>,
  );
  return { store, api };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("存在しない作品の詳細", () => {
  it("404 ならライブラリへ戻る", async () => {
    const { store } = renderPage(apiError(404, "not_found"));

    await waitFor(() => expect(store.get(appRouteAtom).mode).toBe("library"));
  });

  it("5xx では作品ページに留まる", async () => {
    const { store, api } = renderPage(apiError(500, "internal"));

    // 500 を返す詳細の取得が済んだあとで、作品ページに留まることを見る
    await waitFor(() => expect(api.requestsTo(KEY)).toHaveLength(1));
    await settle();
    expect(store.get(appRouteAtom)).toMatchObject({ mode: "workPage", workId: "work-a" });
  });
});
