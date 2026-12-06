// 検索クエリのデバウンスと AbortSignal 伝播の検証。
// 実際の fetch 呼び出し回数・URL・signal をモック経由で検証する。

import { createElement, Suspense } from "react";
import { act, render, renderHook } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider, createStore } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useLibraryDebouncedSearchQuery } from "../../src/entities/library/model/useLibraryDebouncedSearchQuery";
import { useSuspenseLibraryWorks } from "../../src/features/library/model/useLibraryQueries";
import { buildWorksView } from "./fixtures/libraryNav";
import { mockApi, type ApiMock } from "../helpers/api";
import { buildWorksPage } from "../helpers/builders";
import { createTestQueryClient } from "../helpers/render";

const FOLDER_WORKS = "GET /api/smart-folders/:id/works";
const resolvedView = buildWorksView();
if (resolvedView.kind !== "works") throw new Error("作品一覧のビューが必要です");
const view = resolvedView;

function renderWorks(initialQuery: string) {
  const queryClient = createTestQueryClient();
  function WorksQuery({ query }: { query: string }) {
    useSuspenseLibraryWorks(view, query);
    return null;
  }
  function SearchProbe({ query }: { query: string }) {
    const debouncedQuery = useLibraryDebouncedSearchQuery(query, "scope");
    return createElement(
      Suspense,
      { fallback: null },
      createElement(WorksQuery, { query: debouncedQuery }),
    );
  }
  const tree = (query: string) =>
    createElement(
      QueryClientProvider,
      { client: queryClient },
      createElement(JotaiProvider, { store: createStore() }, createElement(SearchProbe, { query })),
    );
  const rendered = render(tree(initialQuery));
  return { ...rendered, rerender: ({ q }: { q: string }) => rendered.rerender(tree(q)) };
}

describe("ライブラリ検索のデバウンス", () => {
  let api: ApiMock;

  beforeEach(() => {
    vi.useFakeTimers();
    api = mockApi({
      [FOLDER_WORKS]: buildWorksPage(),
      "GET /api/tag-prefixes": [],
      "GET /api/tags": [],
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("短時間に連続入力しても、待機後の最新値で1回だけリクエストされる", () => {
    const { rerender } = renderWorks("");
    // マウント時の初回クエリ（検索語なし等）をリセット
    api.clear();

    rerender({ q: "あ" });
    rerender({ q: "あい" });
    rerender({ q: "あいう" });
    // デバウンス待機中は新たな検索リクエストが発行されない
    expect(api.urlsTo(FOLDER_WORKS)).toEqual([]);

    act(() => {
      vi.advanceTimersByTime(250);
    });
    const urls = api.urlsTo(FOLDER_WORKS);
    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain(`/api/smart-folders/all/works?q=${encodeURIComponent("あいう")}`);
  });

  it("検索クリア（空文字）はデバウンスなしで即時リクエストされる", () => {
    const { rerender } = renderWorks("あいう");
    act(() => {
      vi.advanceTimersByTime(250);
    });
    api.clear();

    rerender({ q: "" });
    // タイマーを進めずとも即時発行される
    const urls = api.urlsTo(FOLDER_WORKS);
    expect(urls).toHaveLength(1);
    expect(urls[0]).not.toContain("q=");
  });

  describe("描画ごとの返り値", () => {
    function renderSeries(initial: { q: string; scope: string }) {
      const seen: string[] = [];
      const hook = renderHook(
        ({ q, scope }: { q: string; scope: string }) => {
          const debounced = useLibraryDebouncedSearchQuery(q, scope);
          seen.push(debounced);
          return debounced;
        },
        { initialProps: initial },
      );
      seen.length = 0;
      return { seen, ...hook };
    }

    it("空への変更は、最初の描画から空を返し、前の検索語を残さない", () => {
      const { seen, rerender } = renderSeries({ q: "ボイス", scope: "a" });

      rerender({ q: "", scope: "b" });

      expect(seen[0]).toBe("");
    });

    it("検索語付きで範囲が変わる描画は、最初の描画から route の検索語を返す", () => {
      const { seen, rerender } = renderSeries({ q: "ボイス", scope: "a" });

      rerender({ q: "雨", scope: "b" });

      expect(seen[0]).toBe("雨");
    });

    it("同じ範囲の中の打鍵は、待機のあとに反映する", () => {
      const { seen, result, rerender } = renderSeries({ q: "ボイス", scope: "a" });

      rerender({ q: "ボイス雨", scope: "a" });
      expect(seen[0]).toBe("ボイス");
      expect(result.current).toBe("ボイス");

      act(() => {
        vi.advanceTimersByTime(250);
      });
      expect(result.current).toBe("ボイス雨");
    });
  });

  it("queryFn の AbortSignal が fetch へ伝播される", () => {
    renderWorks("");
    const [request] = api.requestsTo(FOLDER_WORKS);
    expect(request?.init?.signal).toBeInstanceOf(AbortSignal);
  });
});
