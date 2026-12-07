import { createElement, type ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { Provider, createStore } from "jotai";
import { describe, expect, it } from "vitest";
import {
  resolveLibraryView,
  type ResolvedLibraryView,
} from "../../src/entities/library/resolveLibraryView";
import {
  createInitialAppRoute,
  type LibraryRoute,
} from "../../src/entities/navigation/model/appRoute";
import { useSaveSearch } from "../../src/features/library/model/useSaveSearch";
import { useToast } from "../../src/shared/ui/useToast";
import { mockApi } from "../helpers/api";
import {
  buildSmartFolder,
  defaultSmartFolders,
  queryOfCondition,
  sortOf,
} from "../helpers/smartFolders";
import { crowdedQuery, tagsQuery } from "../helpers/queries";
import { toastRequests } from "../helpers/toasts";
import { createTestQueryClient } from "../helpers/render";
import { buildNavActions, buildReadyState } from "./fixtures/libraryNav";
import { LibraryNavigationStub } from "./fixtures/LibraryNavigationStub";

const own = buildSmartFolder({
  id: "sf-own",
  name: "自作",
  query: queryOfCondition({ type: "and", children: [{ type: "tag", tag: "asmr" }] }),
  sort: sortOf("title-asc"),
});

function renderSaveSearch(
  patch: Partial<LibraryRoute> = {},
  forge: Partial<ResolvedLibraryView> = {},
) {
  const route = {
    ...createInitialAppRoute().library,
    seed: 1,
    folderId: "sf-own",
    query: { ...own.query, ...tagsQuery(["asmr", "x"]) },
    ...patch,
  };
  const view = {
    ...resolveLibraryView(route, [...defaultSmartFolders(), own]),
    ...forge,
  } as ResolvedLibraryView;
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(
      Provider,
      { store: createStore() },
      createElement(
        QueryClientProvider,
        {
          client: createTestQueryClient(),
        },
        createElement(
          LibraryNavigationStub,
          { state: buildReadyState({ folderId: "sf-own" }), actions: buildNavActions() },
          children,
        ),
      ),
    );
  return renderHook(() => ({ save: useSaveSearch(view), other: useToast() }), {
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
      query: own.query,
    });
  });
});

describe("上書きで送るソート", () => {
  it("このページで選んだソートも送り、元に戻すと元のソートへ戻す", async () => {
    const mocked = mockApi({ "PATCH /api/smart-folders/:id": () => ({ ...own }) });
    const result = renderSaveSearch({ sort: "added-desc" });

    await result.current.save.overwrite();
    await waitFor(() => expect(toastRequests()).toHaveLength(1));
    toastRequests()[0]!.onAction!();
    await waitFor(() => expect(mocked.requestsTo("PATCH /api/smart-folders/:id")).toHaveLength(2));

    const [overwrite, undo] = mocked.requestsTo("PATCH /api/smart-folders/:id");
    expect(overwrite!.body).toMatchObject({ sort: { id: "added-desc", fixed: false } });
    expect(undo!.body).toMatchObject({ query: own.query, sort: own.sort });
  });

  it("ソートを変えていなければ、ソートは送らない", async () => {
    const mocked = mockApi({ "PATCH /api/smart-folders/:id": () => ({ ...own }) });
    const result = renderSaveSearch();

    await result.current.save.overwrite();

    expect(mocked.requestsTo("PATCH /api/smart-folders/:id")[0]!.body).not.toHaveProperty("sort");
  });
});

describe("保存できない検索条件", () => {
  it("条件式の子が上限に達した値の一覧では、検索を保存のダイアログは開かず理由を出し、操作は「戻す」だけ", async () => {
    const result = renderSaveSearch({ folderId: "by-year", group: "2024", query: crowdedQuery });

    act(() => result.current.save.openSaveDialog());

    await waitFor(() => expect(toastRequests().map((toast) => toast.variant)).toContain("error"));
    expect(result.current.save.ops).toEqual(["reset"]);
  });

  it("上書きは何も送らず、理由を出し、続けて押せる状態に戻る", async () => {
    // 上書きできるビューは、保存する条件が今の検索条件そのもの（正規形）なので、組めない形は通常は作れない。
    // 守りの確認として、上限（80個）を超えた検索条件を持つ view を作る
    const tags80 = Array.from({ length: 80 }, (_, i) => `t${i}`);
    const mocked = mockApi({ "PATCH /api/smart-folders/:id": () => ({ ...own }) });
    const result = renderSaveSearch({}, { query: tagsQuery([...tags80, "x"]) });

    await result.current.save.overwrite();
    await result.current.save.overwrite();

    expect(mocked.requestsTo("PATCH /api/smart-folders/:id")).toHaveLength(0);
    expect(toastRequests().map((toast) => toast.variant)).toContain("error");
  });
});
