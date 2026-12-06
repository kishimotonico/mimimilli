import { describe, expect, it } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useLibraryWorkIds } from "../../src/features/library/model/useLibraryQueries";
import { buildWorksView } from "./fixtures/libraryNav";
import type { WorksView } from "../../src/entities/library/resolveLibraryView";
import { SMART_FOLDER_QUERY_KEYS } from "../../src/entities/smart-folder/queryKeys";
import { folderWorksParams } from "../../src/features/library/model/folderWorksRequest";
import { mockApi } from "../helpers/api";

function setup(
  enabled: boolean,
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
) {
  const api = mockApi({
    "GET /api/smart-folders/:id/work-ids": { ids: ["w1", "w2"], bookmarkedIds: ["w2"] },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const view = buildWorksView();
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

describe("useLibraryWorkIds の古い結果", () => {
  it("無効化されたまま残った古い結果は、取り直しが済むまで返さない", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const view = buildWorksView() as WorksView;
    const key = SMART_FOLDER_QUERY_KEYS.workIds(view.folder.id, folderWorksParams(view, ""));
    client.setQueryData(key, { ids: ["w1"], bookmarkedIds: [] });
    await client.invalidateQueries({ queryKey: SMART_FOLDER_QUERY_KEYS.allWorks() });

    const { hook } = setup(false, client);
    expect(hook.result.current.data).toBeUndefined();

    hook.rerender({ on: true });
    expect(hook.result.current.data).toBeUndefined();
    await waitFor(() =>
      expect(hook.result.current.data).toEqual({ ids: ["w1", "w2"], bookmarkedIds: ["w2"] }),
    );
  });
});
