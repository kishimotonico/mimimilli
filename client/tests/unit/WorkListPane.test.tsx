import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import { act, cleanup, screen } from "@testing-library/react";
import { renderWithProviders } from "../helpers/render";
import { Provider as JotaiProvider, createStore } from "jotai";
import type { WorkListItem } from "@mimimilli/shared";
import WorkListPane from "../../src/widgets/work-list/ui/WorkListPane";
import type { WorkResultsProps } from "../../src/widgets/work-list/ui/workResultsProps";
import { seedLibraryRoute } from "../helpers/route";
import { buildWorkListItem } from "../helpers/builders";
import { clearResizeObservers, flushAllResizeObservers, mockElementSize } from "./setup";

vi.mock(import("../../src/widgets/work-list/ui/WorkBulkActionsProvider"), () => ({
  useWorkBulkActions: () => ({ setBookmark: vi.fn(), addTag: vi.fn(), unregister: vi.fn() }),
}));

vi.mock(import("../../src/entities/player/model/usePlayWork"), () => ({
  usePlayWork: () => ({
    playWork: vi.fn(),
    resumeWork: vi.fn(),
    playTrack: vi.fn(),
    enqueueWorks: vi.fn(),
    enqueueTrack: vi.fn(),
    playFiles: vi.fn(),
  }),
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
  selectedWorkId?: string | null;
  works?: WorkListItem[];
  worksQueryKey?: string;
  isPending?: boolean;
  dockedBarActive?: boolean;
  pagination?: Partial<WorkResultsProps["pagination"]>;
  emptyState?: WorkResultsProps["emptyState"];
}

function buildProps(overrides: WorkListPaneTestOverrides): WorkResultsProps {
  return {
    works: overrides.works ?? createWorks(100),
    selectionScopeKey: "scope",
    worksQueryKey: overrides.worksQueryKey ?? "key-1",
    isPending: overrides.isPending,
    dockedBarActive: overrides.dockedBarActive ?? false,
    pagination: { hasNextPage: false, ...overrides.pagination },
    emptyState: overrides.emptyState ?? null,
    backgroundMenuItems: () => null,
    workIds: { data: undefined, fetchAll: vi.fn() },
    unregister: { start: vi.fn(), busy: false },
  };
}

function renderWorkListPane(overrides: WorkListPaneTestOverrides = {}) {
  const store = createStore();

  return renderWithProviders(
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
    const { rerender } = renderWithProviders(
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
    seedLibraryRoute(store, { selectedWorkId: overrides.selectedWorkId ?? null });
    const result = renderWithProviders(
      <JotaiProvider store={store}>
        <WorkListPane {...buildProps(overrides)} />
      </JotaiProvider>,
    );
    return {
      rerenderWith: (next: WorkListPaneTestOverrides) => {
        act(() => seedLibraryRoute(store, { selectedWorkId: next.selectedWorkId ?? null }));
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
    renderWith({ works: createWorks(1_000), selectedWorkId: "work-500" });
    await settle();

    const tops = scrollToSpy.mock.calls.map(([arg]) => (arg as ScrollToOptions).top ?? 0);
    // work-500の行は 4 + 500 * 43 付近。末尾揃えで 600 のビューポート分だけ手前になる
    expect(Math.max(...tops)).toBeGreaterThan(20_000);
    expect(Math.max(...tops)).toBeLessThan(22_000);
  });

  it("選択を解除してもスクロールしない", async () => {
    const scrollToSpy = vi.spyOn(Element.prototype, "scrollTo").mockImplementation(() => {});
    const works = createWorks(1_000);
    const { rerenderWith } = renderWith({ works, selectedWorkId: "work-500" });
    await settle();
    scrollToSpy.mockClear();

    rerenderWith({ works, selectedWorkId: null });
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

  it("0件のときは emptyState を出し、作品があるときは出さない", () => {
    const { unmount } = renderWorkListPane({ works: [], emptyState: <p>空の案内</p> });
    expect(screen.getByText("空の案内")).toBeInTheDocument();
    unmount();

    renderWorkListPane({ emptyState: <p>空の案内</p> });
    expect(screen.queryByText("空の案内")).toBeNull();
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
