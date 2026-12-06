import { createElement } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import LibraryBreadcrumbs from "../../src/features/library/ui/LibraryBreadcrumbs";
import type { LibraryViewState } from "../../src/entities/library/model/libraryViewState";
import type { LibraryViewActions } from "../../src/entities/library/model/libraryNavigationHooks";
import { clearResizeObservers, flushAllResizeObservers, mockElementSize } from "./setup";
import { groupsQueryOf, mockApi } from "../helpers/api";
import { buildGroupValueItem } from "../helpers/builders";
import { nts } from "../helpers/tag";
import { buildNavActions, buildReadyState } from "./fixtures/libraryNav";
import { LibraryNavigationStub } from "./fixtures/LibraryNavigationStub";

beforeEach(() => {
  mockApi({ "GET /api/tag-prefixes": [] });
});

afterEach(() => {
  cleanup();
  clearResizeObservers();
});

function breadcrumbsElement(state: LibraryViewState, actions: LibraryViewActions) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return createElement(
    QueryClientProvider,
    { client: queryClient },
    createElement(
      "div",
      { className: "mle-app" },
      createElement(LibraryNavigationStub, { state, actions }, createElement(LibraryBreadcrumbs)),
    ),
  );
}

function renderBreadcrumbs(state: LibraryViewState, actions = buildNavActions()) {
  return { actions, ...render(breadcrumbsElement(state, actions)) };
}

describe("LibraryBreadcrumbs", () => {
  it("値を選んでいなければ「ライブラリ / スマートフォルダー名」を出し、「ライブラリ」は「すべて」へ戻る", () => {
    const { actions } = renderBreadcrumbs(buildReadyState({ folderId: "fav" }));

    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual([
      "ライブラリ",
      "お気に入り",
    ]);
    fireEvent.click(screen.getByRole("button", { name: "ライブラリ" }));
    expect(actions.openFolder).toHaveBeenCalledWith("all");
  });

  it("グループの値の作品一覧は「ライブラリ / スマートフォルダー名 / 値」で、スマートフォルダー名は値一覧へ戻る操作（backToValueList）", () => {
    const { actions } = renderBreadcrumbs(buildReadyState({ folderId: "by-cv", group: "藤田茜" }));

    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual([
      "ライブラリ",
      "CV別",
      "藤田茜",
    ]);
    fireEvent.click(screen.getByRole("button", { name: "CV別" }));
    expect(actions.backToValueList).toHaveBeenCalledWith();
  });

  it("値をクリックすると兄弟の値のドロップダウンが開き、選ぶと selectGroupValue を呼ぶ", async () => {
    const api = mockApi({
      "GET /api/tag-prefixes": [],
      "GET /api/smart-folders/:id/groups": [
        buildGroupValueItem({ value: "藤田茜", count: 4 }),
        buildGroupValueItem({ value: "天音かなで", count: 3 }),
      ],
    });
    const sizeMock = mockElementSize(260, 260);
    const { actions } = renderBreadcrumbs(buildReadyState({ folderId: "by-cv", group: "藤田茜" }));

    const trigger = screen.getByRole("button", { name: "藤田茜" });
    await userEvent.click(trigger);
    await waitFor(() => {
      expect(document.querySelector('.mll-qlist__body[role="group"]')).toBeInTheDocument();
    });
    await waitFor(() =>
      expect(api.requestsTo("GET /api/smart-folders/:id/groups")).toHaveLength(1),
    );
    expect(groupsQueryOf(api.requestsTo("GET /api/smart-folders/:id/groups")[0]!)).toEqual({
      groupBy: "prefix:cv",
      groupSort: "count-desc",
    });
    await waitFor(() => expect(screen.getByLabelText("cvを検索")).toHaveFocus());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
      flushAllResizeObservers({ width: 260, height: 260 });
    });

    await userEvent.click(await screen.findByRole("button", { name: /^天音かなで ?3/ }));
    expect(actions.selectGroupValue).toHaveBeenCalledWith("天音かなで");
    expect(trigger).toHaveFocus();
    sizeMock.restore();
  });

  it("値一覧へ戻ると兄弟のドロップダウンを閉じる", async () => {
    mockApi({
      "GET /api/tag-prefixes": [],
      "GET /api/smart-folders/:id/groups": [buildGroupValueItem({ value: "藤田茜", count: 4 })],
    });
    const { actions, rerender } = renderBreadcrumbs(
      buildReadyState({ folderId: "by-cv", group: "藤田茜" }),
    );

    await userEvent.click(screen.getByRole("button", { name: "藤田茜" }));
    await waitFor(() => expect(screen.getByLabelText("cvを検索")).toBeInTheDocument());

    rerender(breadcrumbsElement(buildReadyState({ folderId: "by-cv" }), actions));
    expect(screen.queryByLabelText("cvを検索")).toBeNull();
  });

  it("兄弟の値のドロップダウンは、今のチップと検索語をかけた値と件数を取る", async () => {
    const api = mockApi({
      "GET /api/tag-prefixes": [],
      "GET /api/smart-folders/:id/groups": [buildGroupValueItem({ value: "天音かなで", count: 1 })],
    });
    const sizeMock = mockElementSize(260, 260);
    renderBreadcrumbs(
      buildReadyState({
        folderId: "by-cv",
        group: "藤田茜",
        selectedTags: nts(["ASMR"]),
        q: "雨",
      }),
    );

    await userEvent.click(screen.getByRole("button", { name: "藤田茜" }));
    await waitFor(() =>
      expect(api.requestsTo("GET /api/smart-folders/:id/groups")).toHaveLength(1),
    );
    expect(groupsQueryOf(api.requestsTo("GET /api/smart-folders/:id/groups")[0]!)).toEqual({
      groupBy: "prefix:cv",
      groupSort: "count-desc",
      tags: ["ASMR"],
      q: "雨",
    });
    sizeMock.restore();
  });

  it("スマートフォルダー一覧が無い間は、仮の「すべて」を出さず「ライブラリ」だけにする", () => {
    for (const foldersStatus of ["pending", "error"] as const) {
      const { unmount } = renderBreadcrumbs({ foldersStatus, foldersError: null });
      expect(screen.queryByRole("button", { name: "すべて" })).toBeNull();
      expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["ライブラリ"]);
      unmount();
    }
  });
});
