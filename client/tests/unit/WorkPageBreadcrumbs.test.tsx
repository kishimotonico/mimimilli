import { createElement } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { Provider, createStore } from "jotai";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import WorkPageBreadcrumbs from "../../src/features/work-page/ui/WorkPageBreadcrumbs";
import type { LibraryRoute } from "../../src/entities/navigation/model/appRoute";
import { navigateAtom, appModeAtom } from "../../src/entities/navigation/model/appRouteStore";
import { createInitialAppRoute } from "../../src/entities/navigation/model/appRoute";
import { apiError, mockApi } from "../helpers/api";
import { buildNavActions, buildReadyState } from "./fixtures/libraryNav";
import { LibraryNavigationStub } from "./fixtures/LibraryNavigationStub";
import { createTestQueryClient } from "../helpers/render";

beforeEach(() => {
  mockApi({ "GET /api/works/:id": () => apiError(500, "internal", "失敗") });
});

afterEach(cleanup);

function renderCrumbs(library: Partial<LibraryRoute>) {
  const store = createStore();
  const actions = buildNavActions();
  const state = buildReadyState(library);
  store.set(navigateAtom, { ...createInitialAppRoute(), mode: "workPage", workId: "w1" });
  render(
    createElement(
      QueryClientProvider,
      { client: createTestQueryClient() },
      createElement(
        Provider,
        { store },
        createElement(
          LibraryNavigationStub,
          { state, actions },
          createElement(WorkPageBreadcrumbs),
        ),
      ),
    ),
  );
  return { store, actions };
}

describe("WorkPageBreadcrumbs", () => {
  it("「ライブラリ」は「すべて」へ入り直す", () => {
    const { actions } = renderCrumbs({ folderId: "by-cv", group: "藤田茜" });

    fireEvent.click(screen.getByRole("button", { name: "ライブラリ" }));
    expect(actions.openFolder).toHaveBeenCalledWith("all");
  });

  it("グループの値があるときのスマートフォルダー名は値一覧へ戻り、値は保持している一覧へ戻る", () => {
    const { store, actions } = renderCrumbs({ folderId: "by-cv", group: "藤田茜" });

    fireEvent.click(screen.getByRole("button", { name: "CV別" }));
    expect(actions.backToValueList).toHaveBeenCalledWith();

    fireEvent.click(screen.getByRole("button", { name: "藤田茜" }));
    expect(store.get(appModeAtom)).toBe("library");
  });

  it("グループ分けを持たないスマートフォルダー名は保持している状態のまま一覧へ戻る", () => {
    const { store, actions } = renderCrumbs({ folderId: "fav" });

    fireEvent.click(screen.getByRole("button", { name: "お気に入り" }));
    expect(actions.backToValueList).not.toHaveBeenCalled();
    expect(store.get(appModeAtom)).toBe("library");
  });
});
