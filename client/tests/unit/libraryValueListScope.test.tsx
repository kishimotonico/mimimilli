// 値一覧の値と件数は、今のチップと検索語をかけた母集団で数える（ADR-0041）。
import { createElement, type ReactNode } from "react";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useLibrarySupportingQueries } from "../../src/features/library/model/useLibraryQueries";
import { buildWorksView } from "./fixtures/libraryNav";
import { groupsQueryOf, mockApi, type ApiRequest } from "../helpers/api";
import { buildGroupValueItem } from "../helpers/builders";
import { queryOf } from "../helpers/queries";
import { createTestQueryClient } from "../helpers/render";

const KEY = "POST /api/library/groups";

function wrapper({ children }: { children: ReactNode }) {
  const queryClient = createTestQueryClient();
  return createElement(QueryClientProvider, { client: queryClient }, children);
}

describe("値一覧のクエリの母集団", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("今の検索条件（タグ・キーワード）をかける", async () => {
    const api = mockApi({
      [KEY]: [buildGroupValueItem({ value: "藤田茜" })],
      "GET /api/tags": [],
      "GET /api/tag-prefixes": [],
    });
    const view = buildWorksView({ folderId: "by-cv", query: queryOf({ tags: ["ASMR"], q: "雨" }) });

    const { result } = renderHook(() => useLibrarySupportingQueries(view), { wrapper });

    await waitFor(() => expect(result.current.groupValueItems).toHaveLength(1));
    expect(groupsQueryOf(api.requestsTo(KEY)[0]!)).toEqual({
      groupBy: "prefix:cv",
      groupSort: "count-desc",
      tags: ["ASMR"],
      q: "雨",
    });
  });

  it("保存どおりの検索条件なら何も足さない", async () => {
    const api = mockApi({
      [KEY]: [buildGroupValueItem({ value: "藤田茜" })],
      "GET /api/tags": [],
      "GET /api/tag-prefixes": [],
    });
    const view = buildWorksView({ folderId: "by-cv" });

    const { result } = renderHook(() => useLibrarySupportingQueries(view), { wrapper });

    await waitFor(() => expect(result.current.groupValueItems).toHaveLength(1));
    expect(groupsQueryOf(api.requestsTo(KEY)[0]!)).toEqual({
      groupBy: "prefix:cv",
      groupSort: "count-desc",
    });
  });

  it("検索条件が変わって前の結果の0件を出している間は取得中として扱う", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    mockApi({
      [KEY]: async (request: ApiRequest) => {
        if (groupsQueryOf(request).q === "雨") {
          await gate;
          return [buildGroupValueItem({ value: "藤田茜" })];
        }
        return [];
      },
      "GET /api/tags": [],
      "GET /api/tag-prefixes": [],
    });
    const first = buildWorksView({ folderId: "by-cv" });
    const second = buildWorksView({ folderId: "by-cv", query: queryOf({ q: "雨" }) });

    const { result, rerender } = renderHook(
      ({ view }: { view: typeof first }) => useLibrarySupportingQueries(view),
      { wrapper, initialProps: { view: first } },
    );
    await waitFor(() => expect(result.current.isGroupValuesLoading).toBe(false));
    expect(result.current.groupValueItems).toHaveLength(0);

    rerender({ view: second });
    expect(result.current.isGroupValuesLoading).toBe(true);

    release();
    await waitFor(() => expect(result.current.groupValueItems).toHaveLength(1));
    expect(result.current.isGroupValuesLoading).toBe(false);
  });
});
