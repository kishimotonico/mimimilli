// 作品一覧（グリッド・リスト）の描き直しの範囲。fixture large 相当の件数で、
// レイアウト計算の回数と、行・タイルが描き直された回数を数える。
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider as JotaiProvider, createStore } from "jotai";
import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import LibraryView from "../../src/features/library/ui/LibraryView";
import { WorkBulkActionsProvider } from "../../src/widgets/work-list/ui/WorkBulkActionsProvider";
import { LibraryNavigationProvider } from "../../src/entities/library/ui/LibraryNavigationProvider";
import { libraryViewModeAtom } from "../../src/features/library/model/atoms";
import { workGridLayoutModeAtom } from "../../src/widgets/work-list/model/workGridAtoms";
import type { ViewMode } from "../../src/entities/library/types";
import type { GridLayoutMode } from "../../src/widgets/work-list/model/workGridAtoms";
import { mockApi } from "../helpers/api";
import { appShellRoutes } from "../helpers/appShellApi";
import { buildWork, buildWorkListItem, buildWorksPage } from "../helpers/builders";
import { seedLibraryRoute } from "../helpers/route";
import { createSmartFolderQueryClient } from "../helpers/smartFolders";
import { setPlayingWork } from "./fixtures/playerCore";
import { clearResizeObservers, flushAllResizeObservers, mockElementSize } from "./setup";

const spies = vi.hoisted(() => ({
  layouts: vi.fn(),
  coverRenders: new Map<string, number>(),
}));

vi.mock(import("../../src/widgets/work-list/model/justifiedLayout"), async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../src/widgets/work-list/model/justifiedLayout")>();
  return {
    ...actual,
    computeJustifiedLayout: (...args: Parameters<typeof actual.computeJustifiedLayout>) => {
      spies.layouts();
      return actual.computeJustifiedLayout(...args);
    },
  };
});

vi.mock("../../src/entities/work/ui/CoverImg", () => ({
  default: ({ id }: { id: string }) => {
    spies.coverRenders.set(id, (spies.coverRenders.get(id) ?? 0) + 1);
    return null;
  },
}));

vi.mock("../../src/features/library/ui/WorkPanePatchScope", () => ({
  WorkPanePatchScope: () => null,
}));

vi.mock("../../src/entities/player/model/usePlayWork", () => {
  const actions = {
    playWork: vi.fn(),
    resumeWork: vi.fn(),
    playTrack: vi.fn(),
    enqueueWorks: vi.fn(),
    enqueueTrack: vi.fn(),
    playFiles: vi.fn(),
  };
  return { usePlayWork: () => actions };
});

const LARGE = 400;

const works = Array.from({ length: LARGE }, (_, i) =>
  buildWorkListItem({
    id: `w${i}`,
    title: `作品${i}`,
    cover: {
      image: `w${i}.jpg`,
      dimensions: { width: 300 + (i % 7) * 40, height: 400 },
      version: "1",
    },
  }),
);

let sizeMock: { restore: () => void };

beforeEach(() => {
  sizeMock = mockElementSize(800, 600);
  spies.layouts.mockClear();
  spies.coverRenders.clear();
});

afterEach(() => {
  cleanup();
  sizeMock.restore();
  clearResizeObservers();
});

async function renderLibrary(options: { viewMode: ViewMode; layout: GridLayoutMode }) {
  mockApi(
    appShellRoutes({
      "POST /api/library/works": () => buildWorksPage(works, { total: works.length }),
      "POST /api/library/work-ids": () => ({
        ids: works.map((work) => work.id),
        bookmarkedIds: [],
      }),
      "GET /api/works/:id": ({ params }) => buildWork({ id: params.id }),
    }),
  );
  const store = createStore();
  store.set(libraryViewModeAtom, options.viewMode);
  store.set(workGridLayoutModeAtom, options.layout);
  seedLibraryRoute(store, { folderId: "all" });
  render(
    <QueryClientProvider client={createSmartFolderQueryClient()}>
      <JotaiProvider store={store}>
        <WorkBulkActionsProvider>
          <LibraryNavigationProvider>
            <LibraryView dockedBarActive={false} />
          </LibraryNavigationProvider>
        </WorkBulkActionsProvider>
      </JotaiProvider>
    </QueryClientProvider>,
  );
  await screen.findAllByRole("button", { name: /を選択、Enterで再生/ });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    flushAllResizeObservers({ width: 800, height: 600 });
  });
  const initialLayouts = spies.layouts.mock.calls.length;
  const reset = () => {
    spies.layouts.mockClear();
    spies.coverRenders.clear();
  };
  reset();
  return {
    store,
    reset,
    /** 初回描画までに計算したレイアウトの数（justified に入っていることの確認用） */
    initialLayouts,
    layouts: () => spies.layouts.mock.calls.length,
    /** 描き直された行・タイルの数（のべ） */
    rendered: () => [...spies.coverRenders.values()].reduce((sum, count) => sum + count, 0),
    renderedIds: () => [...spies.coverRenders.keys()],
  };
}

const tile = (index: number) =>
  screen.getByRole("button", { name: new RegExp(`^作品${index}を選択`) });

describe("作品一覧の描き直し（fixture large）", () => {
  describe("ジャスティファイドグリッド", () => {
    it("単一選択・複数選択・再生開始・一時停止でレイアウトを計算し直さない", async () => {
      const library = await renderLibrary({ viewMode: "grid", layout: "justified" });
      expect(library.initialLayouts).toBeGreaterThan(0);
      const user = userEvent.setup();

      await user.click(tile(1));
      const afterSelect = library.layouts();
      await user.keyboard("{Control>}");
      await user.click(tile(2));
      await user.keyboard("{/Control}");
      const afterMulti = library.layouts();
      act(() => setPlayingWork(library.store, "w1"));
      const afterPlay = library.layouts();
      act(() => setPlayingWork(library.store, "w1", { isPlaying: false }));
      const afterPause = library.layouts();

      expect([afterSelect, afterMulti, afterPlay, afterPause]).toEqual([0, 0, 0, 0]);
    });

    it("選択・再生の変化で描き直されるのは、変わったタイルだけ", async () => {
      const library = await renderLibrary({ viewMode: "grid", layout: "justified" });
      const user = userEvent.setup();

      await user.click(tile(1));
      const select = library.rendered();
      library.reset();
      act(() => setPlayingWork(library.store, "w1"));
      const play = library.rendered();

      // 選択した1件と、Tab ストップが移る1件
      expect(select).toBeGreaterThanOrEqual(1);
      expect(select).toBeLessThanOrEqual(2);
      // 再生中になった1件だけ
      expect(play).toBe(1);
    });
  });

  describe("スクロール", () => {
    for (const [name, viewMode, layout, scroller] of [
      ["正方形グリッド", "grid", "square", ".mll-grid-scroll"],
      ["ジャスティファイドグリッド", "grid", "justified", ".mll-grid-scroll"],
      ["リスト", "list", "square", ".mle-col__list"],
    ] as const) {
      it(`${name}で仮想行の範囲が変わると、描き直されるのは新しく出たタイル・行だけ`, async () => {
        const library = await renderLibrary({ viewMode, layout });
        const before = new Set(
          screen
            .getAllByRole("button", { name: /を選択、Enterで再生/ })
            .map((el) => el.getAttribute("data-work-id")),
        );
        const scrollEl = document.querySelector<HTMLElement>(scroller);
        if (!scrollEl) throw new Error("scroll element not found");

        await act(async () => {
          scrollEl.scrollTop = 600;
          scrollEl.dispatchEvent(new Event("scroll"));
        });

        const after = screen
          .getAllByRole("button", { name: /を選択、Enterで再生/ })
          .map((el) => el.getAttribute("data-work-id"));
        const stale = library.renderedIds().filter((id) => before.has(id));
        expect(after.some((id) => !before.has(id))).toBe(true);
        expect(library.renderedIds().some((id) => !before.has(id))).toBe(true);
        // Tab ストップ（roving tabindex）が移る1件だけは、見えていた行でも描き直す
        expect(stale.length).toBeLessThanOrEqual(1);
      });
    }
  });
});
