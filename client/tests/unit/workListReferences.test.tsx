// 参照が変わる原因を断つ変更の確認。変わっていない部分は同じ参照のまま残る。
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Provider as JotaiProvider, createStore } from "jotai";
import { type InfiniteData } from "@tanstack/react-query";
import type { GroupBy, WorksPage } from "@mimimilli/shared";
import GroupValueList from "../../src/features/library/ui/GroupValueList";
import { patchBookmarkedInQueryCache } from "../../src/entities/library/model/workPatchListCache";
import { buildGroupValueItem, buildWorkListItem, buildWorksPage } from "../helpers/builders";
import { createTestQueryClient } from "../helpers/render";

const rowBuilds = vi.hoisted(() => vi.fn());

vi.mock(
  import("../../src/features/library/model/groupValueDisplayRows"),
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import("../../src/features/library/model/groupValueDisplayRows")
      >();
    return {
      ...actual,
      buildGroupValueDisplayRows: (
        ...args: Parameters<typeof actual.buildGroupValueDisplayRows>
      ) => {
        rowBuilds();
        return actual.buildGroupValueDisplayRows(...args);
      },
    };
  },
);

afterEach(cleanup);

describe("patchBookmarkedInQueryCache", () => {
  const key = ["works", "k"];
  const page = (ids: string[]): WorksPage =>
    buildWorksPage(ids.map((id) => buildWorkListItem({ id, title: id })));

  it("切り替えた作品を含まないページは同じ参照のまま残る", () => {
    const queryClient = createTestQueryClient();
    const pages = [page(["a", "b"]), page(["c", "d"]), page(["e"])];
    queryClient.setQueryData<InfiniteData<WorksPage>>(key, { pages, pageParams: [1, 2, 3] });

    patchBookmarkedInQueryCache(queryClient, key, "c", true);

    const next = queryClient.getQueryData<InfiniteData<WorksPage>>(key)!;
    expect(next.pages[0]).toBe(pages[0]);
    expect(next.pages[2]).toBe(pages[2]);
    expect(next.pages[1]).not.toBe(pages[1]);
    expect(next.pages[1]!.items[1]).toBe(pages[1]!.items[1]);
    expect(next.pages[1]!.items[0]).toMatchObject({ id: "c", bookmarked: true });
  });

  it("すでに同じ値なら、キャッシュを書き換えない", () => {
    const queryClient = createTestQueryClient();
    const data = { pages: [page(["a"])], pageParams: [1] };
    queryClient.setQueryData<InfiniteData<WorksPage>>(key, data);

    patchBookmarkedInQueryCache(queryClient, key, "a", false);

    expect(queryClient.getQueryData(key)).toBe(data);
  });
});

describe("GroupValueList の表示行", () => {
  const CV: GroupBy = { kind: "prefix", prefix: "cv" };
  const items = [buildGroupValueItem({ value: "藤田茜" }), buildGroupValueItem({ value: "天音" })];

  const element = (extra: { isGroupValuesLoading?: boolean }) => (
    <JotaiProvider store={createStore()}>
      <GroupValueList
        groupBy={CV}
        sort="count-desc"
        onSortChange={vi.fn()}
        groupValueItems={items}
        tagPrefixes={[]}
        onSelectValue={vi.fn()}
        {...extra}
      />
    </JotaiProvider>
  );

  it("items・検索語・並びが変わらない描画では組み直さず、検索語が変わると組み直す", () => {
    rowBuilds.mockClear();
    const { rerender } = render(element({}));
    expect(rowBuilds).toHaveBeenCalledTimes(1);

    rerender(element({ isGroupValuesLoading: false }));
    expect(rowBuilds).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "藤" } });
    expect(rowBuilds).toHaveBeenCalledTimes(2);
  });
});
