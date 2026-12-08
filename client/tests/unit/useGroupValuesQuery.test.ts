// 値の候補取得（POST /library/groups）が渡されたスコープ（定義の検索条件・値・チップ・検索語）を
// そのまま母集団として送ることを検証する。件数基準（何を渡すか）は呼び出し側の責務で、
// このフック自体は素通しするだけ。

import { createElement, type ReactNode } from "react";
import { EMPTY_QUERY, type GroupBy, type GroupSortId } from "@mimimilli/shared";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  useGroupValuesQuery,
  type GroupValueScope,
} from "../../src/features/library/model/useGroupValuesQuery";
import { groupsQueryOf, mockApi, type ApiMock } from "../helpers/api";
import { buildGroupValueItem } from "../helpers/builders";
import { queryOf, tagsQuery } from "../helpers/queries";
import { createTestQueryClient } from "../helpers/render";

const KEY = "POST /api/library/groups";

function wrapperFor(queryClient: QueryClient) {
  return ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: queryClient }, children);
}

function renderGroupValues(
  groupBy: GroupBy | null,
  scope: GroupValueScope,
  groupSort: GroupSortId | null = "count-desc",
) {
  const queryClient = createTestQueryClient();
  return renderHook(
    ({ groupBy, scope, groupSort }: Props) => useGroupValuesQuery(groupBy, scope, groupSort),
    { wrapper: wrapperFor(queryClient), initialProps: { groupBy, scope, groupSort } },
  );
}

interface Props {
  groupBy: GroupBy | null;
  scope: GroupValueScope;
  groupSort: GroupSortId | null;
}

describe("useGroupValuesQuery のスコープ素通し", () => {
  let api: ApiMock;

  beforeEach(() => {
    api = mockApi({ [KEY]: [] });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("groupBy と、チップ・検索語・グループの値をそのまま送る", async () => {
    const { result } = renderGroupValues(
      { kind: "prefix", prefix: "cv" },
      {
        query: {
          ...queryOf({ tags: ["cv/藤田茜", "サークル/月白製作所"], q: "雨" }),
          bookmarked: true,
        },
        definition: { ...EMPTY_QUERY, bookmarked: true },
        group: { by: { kind: "prefix", prefix: "サークル" }, value: "月白製作所" },
      },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const [request] = api.requestsTo(KEY);
    expect(api.requestsTo(KEY)).toHaveLength(1);
    expect(request!.body).toEqual({
      query: {
        ...EMPTY_QUERY,
        bookmarked: true,
        keyword: [{ text: "雨", exclude: false }],
        tags: {
          all: [
            { kind: "tag", tag: "cv/藤田茜" },
            { kind: "tag", tag: "サークル/月白製作所" },
          ],
          none: [],
        },
      },
      group: { by: { kind: "prefix", prefix: "サークル" }, value: "月白製作所" },
      groupBy: { kind: "prefix", prefix: "cv" },
      groupSort: "count-desc",
    });
    expect(request && groupsQueryOf(request)).toEqual({
      groupBy: "prefix:cv",
      groupSort: "count-desc",
      group: "月白製作所",
      tags: ["cv/藤田茜", "サークル/月白製作所"],
      q: "雨",
    });
  });

  it("スコープが定義の検索条件だけなら絞り込みを足さない", async () => {
    const { result } = renderGroupValues(
      { kind: "prefix", prefix: "cv" },
      { query: EMPTY_QUERY, definition: EMPTY_QUERY },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(groupsQueryOf(api.requestsTo(KEY)[0]!)).toEqual({
      groupBy: "prefix:cv",
      groupSort: "count-desc",
    });
  });

  it("タグ・追加年の groupBy をそのまま送る", async () => {
    const tag = renderGroupValues({ kind: "tag" }, { query: EMPTY_QUERY, definition: EMPTY_QUERY });
    await waitFor(() => expect(tag.result.current.isSuccess).toBe(true));
    const year = renderGroupValues(
      { kind: "addedYear" },
      { query: EMPTY_QUERY, definition: EMPTY_QUERY },
    );
    await waitFor(() => expect(year.result.current.isSuccess).toBe(true));

    expect(api.requestsTo(KEY).map(groupsQueryOf)).toEqual([
      { groupBy: "tag", groupSort: "count-desc" },
      { groupBy: "addedYear", groupSort: "count-desc" },
    ]);
  });

  it("値の並びは要求に含め、変わると別クエリとして取り直す", async () => {
    const { result, rerender } = renderGroupValues(
      { kind: "prefix", prefix: "cv" },
      { query: EMPTY_QUERY, definition: EMPTY_QUERY },
      "name-asc",
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(groupsQueryOf(api.requestsTo(KEY)[0]!)).toMatchObject({ groupSort: "name-asc" });

    rerender({
      groupBy: { kind: "prefix", prefix: "cv" },
      scope: { query: EMPTY_QUERY, definition: EMPTY_QUERY },
      groupSort: "last-played",
    });

    await waitFor(() => expect(api.requestsTo(KEY)).toHaveLength(2));
    expect(groupsQueryOf(api.requestsTo(KEY)[1]!)).toMatchObject({ groupSort: "last-played" });
  });

  it("keepPrevious なら、検索語が変わって取り直す間も同じ行の前の結果を出したままにする", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const queryClient = createTestQueryClient();
    api = mockApi({
      [KEY]: async (request) => {
        if (groupsQueryOf(request).q === "雨") await gate;
        return [buildGroupValueItem({ value: "藤田茜" })];
      },
    });
    const { result, rerender } = renderHook(
      ({ q }: { q: string }) =>
        useGroupValuesQuery(
          { kind: "prefix", prefix: "cv" },
          { query: queryOf({ q }), definition: EMPTY_QUERY },
          "count-desc",
          { keepPrevious: true },
        ),
      { wrapper: wrapperFor(queryClient), initialProps: { q: "" } },
    );
    await waitFor(() => expect(result.current.data).toHaveLength(1));

    rerender({ q: "雨" });

    expect(result.current.isPlaceholderData).toBe(true);
    expect(result.current.data).toHaveLength(1);
    release();
    await waitFor(() => expect(result.current.isPlaceholderData).toBe(false));
  });

  it("keepPrevious でも、別の定義・別グループ分けには前の結果を出さない", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const queryClient = createTestQueryClient();
    api = mockApi({
      [KEY]: async (request) => {
        if (
          groupsQueryOf(request).groupBy === "tag" ||
          (request.body as { query: { bookmarked: boolean | null } }).query.bookmarked === true
        )
          await gate;
        return [buildGroupValueItem({ value: "藤田茜" })];
      },
    });
    const { result, rerender } = renderHook(
      ({ bookmarked, groupBy }: { bookmarked: boolean | null; groupBy: GroupBy }) =>
        useGroupValuesQuery(
          groupBy,
          { query: { ...EMPTY_QUERY, bookmarked }, definition: { ...EMPTY_QUERY, bookmarked } },
          "count-desc",
          { keepPrevious: true },
        ),
      {
        wrapper: wrapperFor(queryClient),
        initialProps: {
          bookmarked: null as boolean | null,
          groupBy: { kind: "prefix", prefix: "cv" } as GroupBy,
        },
      },
    );
    await waitFor(() => expect(result.current.data).toHaveLength(1));

    rerender({ bookmarked: true, groupBy: { kind: "prefix", prefix: "cv" } });
    expect(result.current.data).toBeUndefined();

    rerender({ bookmarked: null, groupBy: { kind: "tag" } });
    expect(result.current.data).toBeUndefined();
    release();
  });

  it("値の並びが null のときは取得しない", () => {
    renderGroupValues(
      { kind: "prefix", prefix: "cv" },
      { query: EMPTY_QUERY, definition: EMPTY_QUERY },
      null,
    );

    expect(api.requestsTo(KEY)).toHaveLength(0);
  });

  it("groupBy が null のときは取得しない", () => {
    renderGroupValues(null, { query: EMPTY_QUERY, definition: EMPTY_QUERY });

    expect(api.requestsTo(KEY)).toHaveLength(0);
  });

  it("スコープ（フィルタ）が変わるとクエリキーが変わり、別クエリとして再フェッチする", async () => {
    const queryClient = createTestQueryClient();
    const { result, rerender } = renderHook(
      ({ scope }: { scope: GroupValueScope }) =>
        useGroupValuesQuery({ kind: "prefix", prefix: "cv" }, scope, "count-desc"),
      {
        wrapper: wrapperFor(queryClient),
        initialProps: { scope: { query: EMPTY_QUERY, definition: EMPTY_QUERY } as GroupValueScope },
      },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    api.clear();

    rerender({
      scope: { query: tagsQuery(["サークル/月白製作所"]), definition: EMPTY_QUERY },
    });

    await waitFor(() => expect(api.requestsTo(KEY)).toHaveLength(1));
    expect(groupsQueryOf(api.requestsTo(KEY)[0]!)).toEqual({
      groupBy: "prefix:cv",
      groupSort: "count-desc",
      tags: ["サークル/月白製作所"],
    });
  });
});

describe("購読が外れたとき", () => {
  it("進行中の取得を中断する", async () => {
    let signal: AbortSignal | undefined;
    mockApi({
      [KEY]: (request) => {
        signal = request.init?.signal ?? undefined;
        return new Promise(() => {});
      },
    });
    const { unmount } = renderGroupValues(
      { kind: "tag" },
      { query: EMPTY_QUERY, definition: EMPTY_QUERY },
    );
    await vi.waitFor(() => expect(signal).toBeDefined());

    unmount();

    expect(signal?.aborted).toBe(true);
  });
});
