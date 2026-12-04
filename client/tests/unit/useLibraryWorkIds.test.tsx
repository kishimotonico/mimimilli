import { describe, expect, it } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useLibraryWorkIds } from "../../src/features/library/model/useLibraryQueries";
import { buildNav } from "./fixtures/libraryNav";
import { mockApi } from "../helpers/api";

function setup(enabled: boolean) {
  const api = mockApi({
    "GET /api/smart-folders/:id/work-ids": { ids: ["w1", "w2"], bookmarkedIds: ["w2"] },
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const view = buildNav().view;
  const hook = renderHook(({ on }) => useLibraryWorkIds(view, "", on), {
    wrapper,
    initialProps: { on: enabled },
  });
  return { api, hook };
}

describe("useLibraryWorkIds", () => {
  it("有効になるまでは取りに行かず、有効になると全件のIDとお気に入りのIDを返す", async () => {
    const { api, hook } = setup(false);
    expect(hook.result.current.data).toBeUndefined();
    expect(api.requestsTo("GET /api/smart-folders/:id/work-ids")).toHaveLength(0);

    hook.rerender({ on: true });
    await waitFor(() =>
      expect(hook.result.current.data).toEqual({ ids: ["w1", "w2"], bookmarkedIds: ["w2"] }),
    );
  });

  it("fetchAll は有効でなくても呼んだ時点の全件を取る", async () => {
    const { api, hook } = setup(false);
    await expect(hook.result.current.fetchAll()).resolves.toEqual({
      ids: ["w1", "w2"],
      bookmarkedIds: ["w2"],
    });
    expect(api.requestsTo("GET /api/smart-folders/:id/work-ids")).toHaveLength(1);
  });
});
