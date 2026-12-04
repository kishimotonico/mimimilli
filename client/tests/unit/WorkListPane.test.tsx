import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { Provider as JotaiProvider, createStore } from "jotai";
import userEvent from "@testing-library/user-event";
import type { WorkListItem } from "@mimimilli/shared";
import WorkListPane from "../../src/features/library/ui/WorkListPane";
import type { WorkResultsProps } from "../../src/features/library/ui/workResultsProps";
import { buildNav } from "./fixtures/libraryNav";
import { seedLibraryRoute } from "../helpers/route";
import { buildWorkListItem } from "../helpers/builders";
import { nts } from "../helpers/tag";
import { clearResizeObservers, flushAllResizeObservers, mockElementSize } from "./setup";

vi.mock("../../src/features/library/ui/LibraryBulkActionsProvider", () => ({
  useLibraryBulkActions: () => ({ setBookmark: vi.fn(), addTag: vi.fn(), unregister: vi.fn() }),
}));

vi.mock("../../src/entities/player/model/usePlayWork", () => ({
  usePlayWork: () => ({ playWork: vi.fn(), resumeWork: vi.fn() }),
}));

function createWorks(count: number): WorkListItem[] {
  return Array.from({ length: count }, (_, i) =>
    buildWorkListItem({
      id: `work-${i}`,
      title: `作品 ${i}`,
      totalDurationSec: 0,
      trackCount: 0,
    }),
  );
}

interface WorkListPaneTestOverrides {
  nav?: Parameters<typeof buildNav>[0];
  works?: WorkListItem[];
  worksQueryKey?: string;
  isPending?: boolean;
  dockedBarActive?: boolean;
  pagination?: Partial<WorkResultsProps["pagination"]>;
  emptyState?: Partial<WorkResultsProps["emptyState"]>;
}

function buildProps(overrides: WorkListPaneTestOverrides): WorkResultsProps {
  return {
    nav: buildNav(overrides.nav),
    works: overrides.works ?? createWorks(100),
    worksQueryKey: overrides.worksQueryKey ?? "key-1",
    isPending: overrides.isPending,
    dockedBarActive: overrides.dockedBarActive ?? false,
    pagination: { hasNextPage: false, ...overrides.pagination },
    emptyState: { searchQuery: "", onClearSearch: vi.fn(), ...overrides.emptyState },
    workIds: { data: undefined, fetchAll: vi.fn() },
    unregister: { start: vi.fn(), busy: false },
  };
}

function renderWorkListPane(overrides: WorkListPaneTestOverrides = {}) {
  const store = createStore();

  return render(
    <JotaiProvider store={store}>
      <WorkListPane {...buildProps(overrides)} />
    </JotaiProvider>,
  );
}

describe("WorkListPane virtual scrolling", () => {
  let sizeMock: { restore: () => void };

  beforeEach(() => {
    sizeMock = mockElementSize(300, 600) as unknown as { restore: () => void };
  });

  afterEach(() => {
    cleanup();
    sizeMock.restore();
    clearResizeObservers();
  });

  it("renders far fewer rows than total works for 10,000 items", async () => {
    renderWorkListPane({ works: createWorks(10_000) });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
      flushAllResizeObservers({ width: 300, height: 600 });
    });

    const rows = screen.queryAllByRole("button", { name: /作品 \d/ });
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.length).toBeLessThan(10_000);
    expect(rows.length).toBeLessThan(100);
  });

  it("calls onLoadMore when scrolled near the end", async () => {
    const onLoadMore = vi.fn();
    const { container } = renderWorkListPane({
      works: createWorks(1_000),
      pagination: { hasNextPage: true, onLoadMore },
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
      flushAllResizeObservers({ width: 300, height: 600 });
    });

    const listEl = container.querySelector(".mle-col__list");
    if (!(listEl instanceof HTMLElement)) throw new Error("list element not found");

    await act(() => {
      listEl.scrollTop = 1_000_000;
      listEl.dispatchEvent(new Event("scroll"));
    });

    expect(onLoadMore).toHaveBeenCalled();
  });

  it("resets scroll position when worksQueryKey changes", async () => {
    const scrollToSpy = vi.spyOn(Element.prototype, "scrollTo").mockImplementation(() => {});
    const store = createStore();
    const { rerender } = render(
      <JotaiProvider store={store}>
        <WorkListPane {...buildProps({ worksQueryKey: "key-1" })} />
      </JotaiProvider>,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
      flushAllResizeObservers({ width: 300, height: 600 });
    });

    const callsBefore = scrollToSpy.mock.calls.length;

    rerender(
      <JotaiProvider store={store}>
        <WorkListPane {...buildProps({ worksQueryKey: "key-2" })} />
      </JotaiProvider>,
    );

    expect(scrollToSpy.mock.calls.length).toBeGreaterThan(callsBefore);
    scrollToSpy.mockRestore();
  });
});

describe("WorkListPane スクロールのきっかけ", () => {
  let sizeMock: { restore: () => void };

  beforeEach(() => {
    sizeMock = mockElementSize(300, 600) as unknown as { restore: () => void };
  });

  afterEach(() => {
    cleanup();
    sizeMock.restore();
    clearResizeObservers();
    vi.restoreAllMocks();
  });

  async function settle() {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
      flushAllResizeObservers({ width: 300, height: 600 });
    });
  }

  function renderWith(overrides: WorkListPaneTestOverrides) {
    const store = createStore();
    seedLibraryRoute(store, { selectedWorkId: overrides.nav?.selectedWorkId ?? null });
    const result = render(
      <JotaiProvider store={store}>
        <WorkListPane {...buildProps(overrides)} />
      </JotaiProvider>,
    );
    return {
      rerenderWith: (next: WorkListPaneTestOverrides) => {
        act(() => seedLibraryRoute(store, { selectedWorkId: next.nav?.selectedWorkId ?? null }));
        return result.rerender(
          <JotaiProvider store={store}>
            <WorkListPane {...buildProps(next)} />
          </JotaiProvider>,
        );
      },
    };
  }

  it("mount時に選択がある場合、選択作品の行位置へスクロールする", async () => {
    // happy-domはscrollHeightを再現せず、virtualizerがスクロール先を0へ丸めてしまうため固定する
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(1_000_000);
    const scrollToSpy = vi.spyOn(Element.prototype, "scrollTo").mockImplementation(() => {});
    renderWith({ works: createWorks(1_000), nav: { selectedWorkId: "work-500" } });
    await settle();

    const tops = scrollToSpy.mock.calls.map(([arg]) => (arg as ScrollToOptions).top ?? 0);
    // work-500の行は 4 + 500 * 43 付近。末尾揃えで 600 のビューポート分だけ手前になる
    expect(Math.max(...tops)).toBeGreaterThan(20_000);
    expect(Math.max(...tops)).toBeLessThan(22_000);
  });

  it("選択を解除してもスクロールしない", async () => {
    const scrollToSpy = vi.spyOn(Element.prototype, "scrollTo").mockImplementation(() => {});
    const works = createWorks(1_000);
    const { rerenderWith } = renderWith({ works, nav: { selectedWorkId: "work-500" } });
    await settle();
    scrollToSpy.mockClear();

    rerenderWith({ works, nav: { selectedWorkId: null } });
    await settle();

    expect(scrollToSpy).not.toHaveBeenCalled();
  });

  it("worksQueryKeyが変わったとき、選択作品が無ければ先頭へスクロールする", async () => {
    const scrollToSpy = vi.spyOn(Element.prototype, "scrollTo").mockImplementation(() => {});
    const { rerenderWith } = renderWith({});
    await settle();
    scrollToSpy.mockClear();

    rerenderWith({ worksQueryKey: "key-2" });

    expect(scrollToSpy).toHaveBeenCalledWith(expect.objectContaining({ top: 0 }));
  });
});

describe("WorkListPane 空状態", () => {
  afterEach(() => {
    cleanup();
    clearResizeObservers();
  });

  it("お気に入りが0件のとき文脈付きの案内を1行添える（条件の形で判定）", () => {
    renderWorkListPane({ nav: { library: { folderId: "fav" } }, works: [] });
    expect(
      screen.getByText("作品をブックマークするとお気に入りに表示されます"),
    ).toBeInTheDocument();
  });

  it("エラー一覧が0件のとき文脈付きの案内を1行添える（条件が hasError だけ）", () => {
    renderWorkListPane({ nav: { library: { folderId: "error" } }, works: [] });
    expect(
      screen.getByText(
        "元ファイルが見つからない・メタデータの読み込みに失敗した作品はここに表示されます",
      ),
    ).toBeInTheDocument();
  });

  it("選択中フィルタが原因の0件では専用メッセージを出す", () => {
    renderWorkListPane({ nav: { library: { selectedTags: nts(["タグ"]) } }, works: [] });
    expect(screen.getByText("選択中の絞り込みに一致する作品はありません")).toBeInTheDocument();
  });

  it("検索語が原因の0件で検索クリアボタンを出す", async () => {
    const onClearSearch = vi.fn();
    const user = userEvent.setup();
    renderWorkListPane({ works: [], emptyState: { searchQuery: "ASMR", onClearSearch } });

    await user.click(screen.getByRole("button", { name: "検索をクリア" }));
    expect(onClearSearch).toHaveBeenCalledTimes(1);
  });

  it("チップ絞り込みが原因の0件では「絞り込みをすべてクリア」を出す", async () => {
    const clearTags = vi.fn();
    const user = userEvent.setup();
    renderWorkListPane({
      works: [],
      nav: { library: { selectedTags: nts(["タグ"]) }, clearTags },
    });

    await user.click(screen.getByRole("button", { name: "絞り込みをすべてクリア" }));
    expect(clearTags).toHaveBeenCalledTimes(1);
  });

  it("「すべて」以外でチップがあるとき「『すべて』で探す」を出し、押すと searchInAll を呼ぶ", async () => {
    const searchInAll = vi.fn();
    const user = userEvent.setup();
    renderWorkListPane({
      works: [],
      nav: { library: { folderId: "fav", selectedTags: nts(["タグ"]) }, searchInAll },
    });

    await user.click(screen.getByRole("button", { name: "「すべて」で探す" }));
    expect(searchInAll).toHaveBeenCalledTimes(1);
  });

  it("検索語だけでも「『すべて』で探す」を出す", () => {
    renderWorkListPane({
      works: [],
      nav: { library: { folderId: "fav", q: "雨" } },
      emptyState: { searchQuery: "雨" },
    });

    expect(screen.getByRole("button", { name: "「すべて」で探す" })).toBeInTheDocument();
  });

  it("「すべて」自身では「『すべて』で探す」を出さない", () => {
    renderWorkListPane({
      works: [],
      nav: { library: { folderId: "all", selectedTags: nts(["タグ"]) } },
    });

    expect(screen.queryByRole("button", { name: "「すべて」で探す" })).toBeNull();
  });

  it("絞り込みが無い0件では「『すべて』で探す」を出さない", () => {
    renderWorkListPane({ works: [], nav: { library: { folderId: "fav" } } });

    expect(screen.queryByRole("button", { name: "「すべて」で探す" })).toBeNull();
  });
});

describe("WorkListPane の末尾余白（docked bar）", () => {
  let sizeMock: { restore: () => void };

  beforeEach(() => {
    sizeMock = mockElementSize(300, 600) as unknown as { restore: () => void };
  });

  afterEach(() => {
    cleanup();
    sizeMock.restore();
    clearResizeObservers();
  });

  it("docked bar 表示時は virtualizer の paddingEnd が 12px になる", async () => {
    const works = createWorks(1);
    const { container: withoutDocked } = renderWorkListPane({ works });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
      flushAllResizeObservers({ width: 300, height: 600 });
    });
    const wrapperWithout = withoutDocked.querySelector(".mle-col__list > div");
    if (!(wrapperWithout instanceof HTMLElement)) throw new Error("wrapper not found");
    const heightWithout = Number.parseFloat(wrapperWithout.style.height);

    const { container: withDocked } = renderWorkListPane({ works, dockedBarActive: true });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
      flushAllResizeObservers({ width: 300, height: 600 });
    });
    const wrapperWith = withDocked.querySelector(".mle-col__list > div");
    if (!(wrapperWith instanceof HTMLElement)) throw new Error("wrapper not found");
    const heightWith = Number.parseFloat(wrapperWith.style.height);

    // happy-dom は flex スクロールの scrollHeight を再現しないため、paddingEnd の差は
    // 仮想化ラッパーの style.height（= getTotalSize）で検証する。
    expect(heightWith - heightWithout).toBe(8);
  });

  it("仮想化ラッパーに flexShrink:0 が付与される", async () => {
    const { container } = renderWorkListPane({ works: createWorks(5) });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
      flushAllResizeObservers({ width: 300, height: 600 });
    });

    const wrapper = container.querySelector(".mle-col__list > div");
    if (!(wrapper instanceof HTMLElement)) throw new Error("virtualized wrapper not found");
    expect(wrapper.style.flexShrink).toBe("0");
    expect(Number.parseFloat(wrapper.style.height)).toBeGreaterThan(0);
  });
});
