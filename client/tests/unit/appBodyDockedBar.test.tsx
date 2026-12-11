// 再生バーがドッキング表示中は、ライブラリの作品一覧の末尾に余白が増えてバーに隠れないことを
// AppBody → LibraryView → WorkListPane の実コンポーネントで確認する。
import { act, cleanup, render, screen } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider, createStore } from "jotai";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import AppBody from "../../src/app/AppBody";
import { WorkBulkActionsProvider } from "../../src/widgets/work-list/ui/WorkBulkActionsProvider";
import { LibraryNavigationProvider } from "../../src/entities/library/ui/LibraryNavigationProvider";
import { TestPlaybackProvider } from "../helpers/playbackService";
import { playingTrack } from "./fixtures/playerCore";
import { PLAYER_CORE_INITIAL, playerCoreAtom } from "../../src/entities/player/model/atoms";
import { SETTINGS_QUERY_KEYS } from "../../src/entities/settings/queryKeys";
import { libraryViewModeAtom } from "../../src/features/library/model/atoms";
import { playerUiModeAtom } from "../../src/features/player/model/playerPresentationAtoms";
import { mockApi } from "../helpers/api";
import { defaultSmartFolders } from "../helpers/smartFolders";
import {
  buildScanDiagnostics,
  buildSettings,
  buildWorkListItem,
  buildWorksPage,
} from "../helpers/builders";
import { clearResizeObservers, flushAllResizeObservers, mockElementSize } from "./setup";
import { createTestQueryClient } from "../helpers/render";

const WORK = buildWorkListItem({ id: "work-1", title: "作品 1" });

let sizeMock: { restore: () => void };

beforeEach(() => {
  sizeMock = mockElementSize(300, 600);
  mockApi({
    "POST /api/library/works": buildWorksPage([WORK]),
    "GET /api/settings": buildSettings({ rootFolder: "/root" }),
    "GET /api/tag-prefixes": [],
    "GET /api/smart-folders": defaultSmartFolders(),
    "GET /api/tags": [],
    "GET /api/works/missing-count": { count: 0 },
    "GET /api/scan/diagnostics": buildScanDiagnostics(),
  });
});

afterEach(() => {
  cleanup();
  sizeMock.restore();
  clearResizeObservers();
});

async function renderLibraryListHeight(store: ReturnType<typeof createStore>): Promise<number> {
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(SETTINGS_QUERY_KEYS.all(), buildSettings({ rootFolder: "/root" }));
  store.set(libraryViewModeAtom, "list");
  render(
    <QueryClientProvider client={queryClient}>
      <JotaiProvider store={store}>
        <TestPlaybackProvider>
          <LibraryNavigationProvider>
            <WorkBulkActionsProvider>
              <AppBody />
            </WorkBulkActionsProvider>
          </LibraryNavigationProvider>
        </TestPlaybackProvider>
      </JotaiProvider>
    </QueryClientProvider>,
  );
  const row = await screen.findByRole("button", { name: /作品 1/ });
  await act(async () => {
    flushAllResizeObservers({ width: 300, height: 600 });
  });
  const wrapper = row.closest(".mle-col__list")?.firstElementChild;
  if (!(wrapper instanceof HTMLElement)) throw new Error("virtualized wrapper not found");
  return Number.parseFloat(wrapper.style.height);
}

describe("AppBody: 再生バーのドッキング表示と作品一覧の末尾余白", () => {
  it("再生バーが表示されているとき、作品一覧の末尾余白が増える", async () => {
    const heightWithoutBar = await renderLibraryListHeight(createStore());
    cleanup();

    const store = createStore();
    store.set(playerCoreAtom, {
      ...PLAYER_CORE_INITIAL,
      currentTrack: playingTrack(WORK.id, 1, { workTitle: WORK.title }),
    });
    store.set(playerUiModeAtom, "bar");
    const heightWithBar = await renderLibraryListHeight(store);

    expect(heightWithBar - heightWithoutBar).toBe(8);
  });
});
