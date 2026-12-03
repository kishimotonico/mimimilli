import { createElement, type ReactNode } from "react";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider, createStore } from "jotai";
import { describe, expect, it } from "vitest";
import { resolveLibraryView } from "../../src/entities/library/resolveLibraryView";
import { createInitialAppRoute } from "../../src/entities/navigation/model/appRoute";
import { useSaveSearch } from "../../src/features/library/model/useSaveSearch";
import type {
  LibraryViewActions,
  LibraryViewState,
} from "../../src/features/library/model/useLibraryNavigation";
import { useToast } from "../../src/shared/ui/useToast";
import { mockApi } from "../helpers/api";
import { buildSmartFolder, defaultSmartFolders } from "../helpers/smartFolders";
import { nts } from "../helpers/tag";
import { toastRequests } from "../helpers/toasts";

const own = buildSmartFolder({
  id: "sf-own",
  name: "自作",
  condition: { type: "and", children: [{ type: "tag", tag: "asmr" }] },
  sort: "title-asc",
});

function renderSaveSearch() {
  const route = {
    ...createInitialAppRoute().library,
    seed: 1,
    folderId: "sf-own",
    selectedTags: nts(["x"]),
  };
  const view = resolveLibraryView(route, [...defaultSmartFolders(), own]);
  const nav = { foldersStatus: "ready", view } as unknown as LibraryViewState & LibraryViewActions;
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(
      Provider,
      { store: createStore() },
      createElement(
        QueryClientProvider,
        {
          client: new QueryClient({
            defaultOptions: { queries: { retry: false } },
          }),
        },
        children,
      ),
    );
  return renderHook(() => ({ save: useSaveSearch(nav), other: useToast() }), {
    wrapper,
  }).result;
}

describe("検索の上書き", () => {
  it("エラーのトーストが出たままでも、取り消しは並んで出て、押すと上書き前へ戻す", async () => {
    const mocked = mockApi({
      "PATCH /api/smart-folders/:id": () => ({ ...own }),
    });
    const result = renderSaveSearch();
    result.current.other.error("別の操作に失敗しました");

    await result.current.save.overwrite();

    await waitFor(() =>
      expect(toastRequests().map((toast) => toast.message)).toEqual([
        "「自作」を上書きしました",
        "別の操作に失敗しました",
      ]),
    );
    toastRequests()[0]!.onAction!();
    await waitFor(() => expect(mocked.requestsTo("PATCH /api/smart-folders/:id")).toHaveLength(2));
    expect(mocked.requestsTo("PATCH /api/smart-folders/:id")[1]!.body).toMatchObject({
      condition: own.condition,
    });
  });
});
