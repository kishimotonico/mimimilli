import { act, render, screen, waitFor } from "@testing-library/react";
import { queryOf } from "../helpers/queries";
import { Provider as JotaiProvider, createStore } from "jotai";
import { QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { PlayerRuntimeProvider } from "../../src/entities/player/model/PlayerRuntimeProvider";
import LibraryView from "../../src/features/library/ui/LibraryView";
import { WorkBulkActionsProvider } from "../../src/widgets/work-list/ui/WorkBulkActionsProvider";
import { LibraryNavigationProvider } from "../../src/entities/library/ui/LibraryNavigationProvider";
import { libraryRouteAtom } from "../../src/entities/library/model/navigationAtoms";
import { mockApi } from "../helpers/api";
import { settle } from "../helpers/settle";
import { appShellRoutes } from "../helpers/appShellApi";
import { buildWork, buildWorkListItem, buildWorksPage } from "../helpers/builders";
import { seedLibraryRoute } from "../helpers/route";
import { createTestQueryClient } from "../helpers/render";

describe("LibraryView: 0件の画面から選択つきのエントリーへ戻る", () => {
  it("前の画面の「0件」を引きずって、戻った先の選択を外さない", async () => {
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const api = mockApi(
      appShellRoutes({
        "POST /api/library/works": async ({ url }) => {
          if (url.searchParams.get("q") === "zzz") return buildWorksPage();
          await held;
          return buildWorksPage([buildWorkListItem({ id: "w1" })]);
        },
        "GET /api/works/:id": buildWork({ id: "w1", title: "作品1" }),
      }),
    );
    const store = createStore();
    seedLibraryRoute(store, { folderId: "all", query: queryOf({ q: "zzz" }), sort: "added-desc" });
    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <JotaiProvider store={store}>
          <PlayerRuntimeProvider>
            <LibraryNavigationProvider>
              <WorkBulkActionsProvider>
                <LibraryView dockedBarActive={false} />
              </WorkBulkActionsProvider>
            </LibraryNavigationProvider>
          </PlayerRuntimeProvider>
        </JotaiProvider>
      </QueryClientProvider>,
    );

    try {
      await screen.findByRole("button", { name: "検索をクリア" });

      act(() => seedLibraryRoute(store, { query: queryOf({ q: "" }), selectedWorkId: "w1" }));
      // 検索語を外した一覧の取得が始まったあと（応答は止めてある）で、選択が残ることを見る
      await waitFor(() =>
        expect(
          api.calls.filter(
            (request) =>
              request.url.pathname.endsWith("/works") &&
              request.url.searchParams.get("q") !== "zzz",
          ),
        ).not.toHaveLength(0),
      );
      await settle();

      expect(store.get(libraryRouteAtom).selectedWorkId).toBe("w1");
    } finally {
      release();
    }
  });
});
