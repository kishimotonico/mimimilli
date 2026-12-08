// 条件のモーダルの件数: 続けて条件を変えても、待ち（250ms）のあとに limit: 0 の取得が1回だけ走り、待ちの間は stale になる。
import { type ReactNode } from "react";
import { act, renderHook } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_QUERY, type LibraryQuery } from "@mimimilli/shared";
import { useDraftCount } from "../../src/features/library/model/useDraftCount";
import { mockApi } from "../helpers/api";
import { buildWorksPage } from "../helpers/builders";
import { createTestQueryClient } from "../helpers/render";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function setup() {
  const api = mockApi({
    "POST /api/library/works": () => ({ ...buildWorksPage([]), total: 7 }),
  });
  const queryClient = createTestQueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const hook = renderHook(({ query }) => useDraftCount(query, null, null), {
    wrapper,
    initialProps: { query: EMPTY_QUERY as LibraryQuery },
  });
  return { api, ...hook };
}

const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const requests = (api: ReturnType<typeof setup>["api"]) =>
  api.requestsTo("POST /api/library/works");

describe("useDraftCount", () => {
  it("続けて条件を変えても、待ちのあとに最後の条件で件数の取得が1回だけ走り、待ちの間は stale になる", async () => {
    const { api, result, rerender } = setup();
    await advance(250);
    expect(requests(api)).toHaveLength(1);
    expect(result.current).toEqual({ total: 7, stale: false });

    rerender({ query: { ...EMPTY_QUERY, bookmarked: true } });
    await advance(100);
    rerender({ query: { ...EMPTY_QUERY, error: false } });
    await advance(100);

    expect(requests(api)).toHaveLength(1);
    expect(result.current.stale).toBe(true);

    await advance(149);
    expect(requests(api)).toHaveLength(1);
    await advance(1);

    expect(requests(api)).toHaveLength(2);
    expect(requests(api)[1]!.body).toMatchObject({
      query: { ...EMPTY_QUERY, error: false },
      limit: 0,
    });
    await advance(0);
    expect(result.current).toEqual({ total: 7, stale: false });
  });
});
