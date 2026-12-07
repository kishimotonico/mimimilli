import { createElement } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import LibraryBreadcrumbs from "../../src/features/library/ui/LibraryBreadcrumbs";
import type { LibraryViewState } from "../../src/entities/library/model/libraryViewState";
import type { LibraryActions } from "../../src/entities/library/model/libraryNavigationHooks";
import { clearResizeObservers } from "./setup";
import { mockApi } from "../helpers/api";
import { buildNavActions, buildReadyState } from "./fixtures/libraryNav";
import { LibraryNavigationStub } from "./fixtures/LibraryNavigationStub";
import { createTestQueryClient } from "../helpers/render";

beforeEach(() => {
  mockApi({ "GET /api/tag-prefixes": [] });
});

afterEach(() => {
  cleanup();
  clearResizeObservers();
});

function breadcrumbsElement(state: LibraryViewState, actions: LibraryActions) {
  const queryClient = createTestQueryClient();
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

  it("グループの値の作品一覧は「ライブラリ / スマートフォルダー名 / 値」で、値は押せない文字。スマートフォルダー名は値一覧へ戻る操作（backToValueList）", () => {
    const { actions } = renderBreadcrumbs(buildReadyState({ folderId: "by-cv", group: "藤田茜" }));

    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["ライブラリ", "CV別"]);
    expect(screen.getAllByText("藤田茜")[0]).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "CV別" }));
    expect(actions.backToValueList).toHaveBeenCalledWith();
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
