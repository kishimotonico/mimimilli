import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import { act, cleanup, screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "../helpers/render";
import userEvent from "@testing-library/user-event";
import { Provider, createStore } from "jotai";
import type { WorkListItem } from "@mimimilli/shared";
import WorkGrid from "../../src/widgets/work-list/ui/WorkGrid";
import type { WorkResultsProps } from "../../src/widgets/work-list/ui/workResultsProps";
import {
  workGridLayoutModeAtom,
  workTileSizeAtom,
} from "../../src/widgets/work-list/model/workGridAtoms";
import type { GridLayoutMode } from "../../src/widgets/work-list/model/workGridAtoms";
import { seedLibraryRoute } from "../helpers/route";
import { libraryRouteAtom } from "../../src/entities/library/model/navigationAtoms";
import { setPlayingWork } from "./fixtures/playerCore";
import { clearResizeObservers, flushAllResizeObservers, mockElementSize } from "./setup";
import { buildWorkListItem } from "../helpers/builders";

const playWork = vi.hoisted(() => vi.fn());

vi.mock(import("../../src/widgets/work-list/ui/WorkBulkActionsProvider"), () => ({
  useWorkBulkActions: () => ({ setBookmark: vi.fn(), addTag: vi.fn(), unregister: vi.fn() }),
}));

vi.mock(import("../../src/entities/player/model/usePlayWork"), () => ({
  usePlayWork: () => ({
    playWork,
    resumeWork: vi.fn(),
    playTrack: vi.fn(),
    enqueueWorks: vi.fn(),
    enqueueTrack: vi.fn(),
    playFiles: vi.fn(),
  }),
}));

function createWorks(count: number): WorkListItem[] {
  return Array.from({ length: count }, (_, i) =>
    buildWorkListItem({ id: `work-${i}`, title: `作品 ${i}`, totalDurationSec: 0, trackCount: 0 }),
  );
}

interface WorkGridTestOverrides {
  selectedWorkId?: string | null;
  works?: WorkListItem[];
  worksQueryKey?: string;
  isPending?: boolean;
  dockedBarActive?: boolean;
  pagination?: Partial<WorkResultsProps["pagination"]>;
  emptyState?: WorkResultsProps["emptyState"];
}

function buildProps(overrides: WorkGridTestOverrides): WorkResultsProps {
  return {
    works: overrides.works ?? createWorks(100),
    selectionScopeKey: "scope",
    worksQueryKey: overrides.worksQueryKey ?? "key-1",
    isPending: overrides.isPending,
    dockedBarActive: overrides.dockedBarActive,
    pagination: { hasNextPage: false, ...overrides.pagination },
    emptyState: overrides.emptyState ?? null,
    backgroundMenuItems: () => null,
    workIds: { data: undefined, fetchAll: vi.fn() },
    unregister: { start: vi.fn(), busy: false },
  };
}

interface RenderWorkGridOptions {
  overrides?: WorkGridTestOverrides;
  tileSize?: number;
  gridLayoutMode?: GridLayoutMode;
}

function renderWorkGrid({
  overrides = {},
  tileSize = 160,
  gridLayoutMode = "square",
}: RenderWorkGridOptions = {}) {
  const store = createStore();
  store.set(workTileSizeAtom, tileSize);
  store.set(workGridLayoutModeAtom, gridLayoutMode);
  seedLibraryRoute(store, { selectedWorkId: overrides.selectedWorkId ?? null });

  const result = renderWithProviders(
    <Provider store={store}>
      <WorkGrid {...buildProps(overrides)} />
    </Provider>,
  );

  return {
    ...result,
    store,
    // 同じ store を保ったまま props だけ差し替える（atom の値をリセットしない）
    rerenderWorkGrid: (nextOverrides: WorkGridTestOverrides) => {
      act(() => seedLibraryRoute(store, { selectedWorkId: nextOverrides.selectedWorkId ?? null }));
      return result.rerender(
        <Provider store={store}>
          <WorkGrid {...buildProps(nextOverrides)} />
        </Provider>,
      );
    },
  };
}

describe("WorkGrid virtual scrolling", () => {
  let sizeMock: { restore: () => void };

  beforeEach(() => {
    sizeMock = mockElementSize(800, 600) as unknown as { restore: () => void };
  });

  afterEach(() => {
    cleanup();
    sizeMock.restore();
    clearResizeObservers();
  });

  it("マウント直後（ResizeObserver発火前）でも layout effect の同期測定で列数が確定する", () => {
    // ResizeObserver のコールバックをまだ一度も flush していない状態で列数（columnCount）を検証する。
    // containerWidth が 0 のままだと columnCount=1 に落ちて空白同然のレイアウトになるため、
    // useLayoutEffect による getBoundingClientRect() 同期測定で正しい列数が出ることを確認する。
    const { container } = renderWorkGrid({ overrides: { works: createWorks(100) } });

    const row = container.querySelector(".mll-grid-row--square");
    expect(row).not.toBeNull();
    // containerWidth=800, tileSize=160 → columnCount≈5
    expect((row as HTMLElement).style.gridTemplateColumns).toBe("repeat(5, 1fr)");
  });

  it("renders far fewer tiles than total works for 1,000 items", async () => {
    renderWorkGrid({ overrides: { works: createWorks(1_000) } });
    await act(() => flushAllResizeObservers({ width: 800, height: 600 }));

    const tiles = screen.queryAllByRole("button", { name: /を選択、Enterで再生/ });
    expect(tiles.length).toBeGreaterThan(0);
    expect(tiles.length).toBeLessThan(1_000);
    // containerWidth=800, tileSize=160 → columnCount≈5, rowHeight≈207, viewport≈600,
    // overscan=5 行で画面上下に最大でも 10 行程度 = 50 タイル前後が目安。
    expect(tiles.length).toBeLessThan(200);
  });

  it("moves focus to the next row with ArrowDown based on calculated column count", async () => {
    renderWorkGrid({ overrides: { works: createWorks(100) } });
    await act(() => flushAllResizeObservers({ width: 800, height: 600 }));

    const tiles = screen.queryAllByRole("button", { name: /を選択、Enterで再生/ });
    tiles[0]!.focus();
    expect(document.activeElement).toBe(tiles[0]);

    await userEvent.keyboard("{ArrowDown}");

    // columnCount=5 なので 0→5
    await waitFor(() => {
      const focused = document.activeElement as HTMLElement | null;
      expect(focused?.getAttribute("data-flat-index")).toBe("5");
    });
  });

  it("矢印キーでのフォーカス移動は選択も追従させる", async () => {
    const { store } = renderWorkGrid({ overrides: { works: createWorks(100) } });
    await act(() => flushAllResizeObservers({ width: 800, height: 600 }));

    const tiles = screen.queryAllByRole("button", { name: /を選択、Enterで再生/ });
    tiles[0]!.focus();

    await userEvent.keyboard("{ArrowDown}");

    await waitFor(() => {
      expect(store.get(libraryRouteAtom).selectedWorkId).toBe("work-5");
    });
  });

  it("Enterでフォーカス項目を再生する", async () => {
    playWork.mockClear();
    renderWorkGrid({ overrides: { works: createWorks(10) } });
    await act(() => flushAllResizeObservers({ width: 800, height: 600 }));

    const tiles = screen.queryAllByRole("button", { name: /を選択、Enterで再生/ });
    tiles[2]!.focus();

    await userEvent.keyboard("{Enter}");

    expect(playWork).toHaveBeenCalledWith(expect.objectContaining({ id: "work-2" }));
  });

  it("再生中の作品タイルに再生インジケーターを表示する", async () => {
    const store = createStore();
    store.set(workTileSizeAtom, 160);
    store.set(workGridLayoutModeAtom, "square");
    setPlayingWork(store, "work-3", { isPlaying: true });
    renderWithProviders(
      <Provider store={store}>
        <WorkGrid {...buildProps({ works: createWorks(10) })} />
      </Provider>,
    );
    await act(() => flushAllResizeObservers({ width: 800, height: 600 }));

    expect(screen.getByLabelText("再生中")).toBeInTheDocument();
  });

  it("一時停止中は再生インジケーターのアクセシブル名が切り替わる", async () => {
    const store = createStore();
    store.set(workTileSizeAtom, 160);
    store.set(workGridLayoutModeAtom, "square");
    setPlayingWork(store, "work-3", { isPlaying: false });
    renderWithProviders(
      <Provider store={store}>
        <WorkGrid {...buildProps({ works: createWorks(10) })} />
      </Provider>,
    );
    await act(() => flushAllResizeObservers({ width: 800, height: 600 }));

    expect(screen.getByLabelText("一時停止中")).toBeInTheDocument();
  });

  it("resets scroll position when worksQueryKey changes", async () => {
    const scrollToSpy = vi.spyOn(Element.prototype, "scrollTo").mockImplementation(() => {});
    const { rerenderWorkGrid } = renderWorkGrid();
    await act(() => flushAllResizeObservers({ width: 800, height: 600 }));

    const callsBefore = scrollToSpy.mock.calls.length;

    rerenderWorkGrid({ worksQueryKey: "key-2" });

    expect(scrollToSpy.mock.calls.length).toBeGreaterThan(callsBefore);
    scrollToSpy.mockRestore();
  });

  describe("スクロールのきっかけ", () => {
    afterEach(() => vi.restoreAllMocks());

    it("mount時に選択がある場合、選択作品の行位置へスクロールする", async () => {
      // happy-domはscrollHeightを再現せず、virtualizerがスクロール先を0へ丸めてしまうため固定する
      vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(1_000_000);
      const scrollToSpy = vi.spyOn(Element.prototype, "scrollTo").mockImplementation(() => {});
      renderWorkGrid({
        overrides: { works: createWorks(1_000), selectedWorkId: "work-500" },
      });
      await act(() => flushAllResizeObservers({ width: 800, height: 600 }));

      const tops = scrollToSpy.mock.calls.map(([arg]) => (arg as ScrollToOptions).top ?? 0);
      // work-500は5列グリッドの行100付近。先頭(0)や手前の行ではなく、その行の位置まで進む
      expect(Math.max(...tops)).toBeGreaterThan(10_000);
      expect(Math.max(...tops)).toBeLessThan(25_000);
    });

    it("選択を解除してもスクロールしない", async () => {
      const scrollToSpy = vi.spyOn(Element.prototype, "scrollTo").mockImplementation(() => {});
      const works = createWorks(1_000);
      const { rerenderWorkGrid } = renderWorkGrid({
        overrides: { works, selectedWorkId: "work-500" },
      });
      await act(() => flushAllResizeObservers({ width: 800, height: 600 }));
      scrollToSpy.mockClear();

      rerenderWorkGrid({ works, selectedWorkId: null });
      await act(() => flushAllResizeObservers({ width: 800, height: 600 }));

      expect(scrollToSpy).not.toHaveBeenCalled();
    });

    it("列数が変わってもスクロールしない", async () => {
      const scrollToSpy = vi.spyOn(Element.prototype, "scrollTo").mockImplementation(() => {});
      const { container } = renderWorkGrid({
        overrides: { works: createWorks(1_000), selectedWorkId: "work-500" },
      });
      await act(() => flushAllResizeObservers({ width: 800, height: 600 }));
      const columnsBefore =
        container.querySelector<HTMLElement>(".mll-grid-row--square")?.style.gridTemplateColumns;
      scrollToSpy.mockClear();

      await act(() => flushAllResizeObservers({ width: 480, height: 600 }));

      expect(
        container.querySelector<HTMLElement>(".mll-grid-row--square")?.style.gridTemplateColumns,
      ).not.toBe(columnsBefore);

      expect(scrollToSpy).not.toHaveBeenCalled();
    });

    it("worksQueryKeyが変わったとき、選択作品が無ければ先頭へスクロールする", async () => {
      const scrollToSpy = vi.spyOn(Element.prototype, "scrollTo").mockImplementation(() => {});
      const { rerenderWorkGrid } = renderWorkGrid();
      await act(() => flushAllResizeObservers({ width: 800, height: 600 }));
      scrollToSpy.mockClear();

      rerenderWorkGrid({ worksQueryKey: "key-2" });

      expect(scrollToSpy).toHaveBeenCalledWith(expect.objectContaining({ top: 0 }));
    });
  });

  it("calls onLoadMore when scrolled near the end", async () => {
    const onLoadMore = vi.fn();
    const { container } = renderWorkGrid({
      overrides: {
        works: createWorks(1_000),
        pagination: { hasNextPage: true, onLoadMore },
      },
    });
    await act(() => flushAllResizeObservers({ width: 800, height: 600 }));

    const scrollEl = container.querySelector(".mll-grid-scroll");
    if (!(scrollEl instanceof HTMLElement)) throw new Error("scroll element not found");

    // 末尾付近までスクロール
    await act(() => {
      scrollEl.scrollTop = 1_000_000;
      scrollEl.dispatchEvent(new Event("scroll"));
    });

    expect(onLoadMore).toHaveBeenCalled();
  });

  it("preserves aria-label, aria-pressed, and button structure on tiles", async () => {
    renderWorkGrid({ overrides: { works: createWorks(10) } });
    await act(() => flushAllResizeObservers({ width: 800, height: 600 }));

    const tile = screen.queryAllByRole("button", { name: /を選択、Enterで再生/ })[0];
    expect(tile).toHaveAttribute("aria-label", "作品 0を選択、Enterで再生");
    expect(tile).toHaveAttribute("aria-pressed", "false");
    expect(tile).toHaveAttribute("data-flat-index", "0");
  });

  it("renders far fewer tiles in justified mode", async () => {
    renderWorkGrid({
      overrides: { works: createWorks(1_000) },
      gridLayoutMode: "justified",
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
      flushAllResizeObservers({ width: 800, height: 600 });
    });

    const tiles = screen.queryAllByRole("button", { name: /を選択、Enterで再生/ });
    expect(tiles.length).toBeGreaterThan(0);
    expect(tiles.length).toBeLessThan(1_000);
    expect(tiles.length).toBeLessThan(200);
  });
});

describe("WorkGrid empty states", () => {
  afterEach(() => {
    cleanup();
    clearResizeObservers();
  });

  it("0件のときは emptyState を出し、作品があるときは出さない", () => {
    const { unmount } = renderWorkGrid({
      overrides: { works: [], emptyState: <p>空の案内</p> },
    });
    expect(screen.getByText("空の案内")).toBeInTheDocument();
    unmount();

    renderWorkGrid({ overrides: { emptyState: <p>空の案内</p> } });
    expect(screen.queryByText("空の案内")).toBeNull();
  });
});
