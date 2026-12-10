// 作品ページで再生中の行は (workId, trackId) で決まり、別の作品の同じトラック ID の行は再生中にならない。
import { render, screen, waitFor } from "@testing-library/react";
import { Provider as JotaiProvider, createStore } from "jotai";
import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { playerCoreAtom } from "../../src/entities/player/model/atoms";
import { PLAYER_CORE_INITIAL } from "../../src/entities/player/model/playerCoreState";
import { WORK_QUERY_KEYS } from "../../src/entities/work/queryKeys";
import WorkPageView from "../../src/features/work-page/ui/WorkPageView";
import { mockApi } from "../helpers/api";
import { buildWorkEditSnapshotOf } from "../helpers/builders";
import { seedAppMode } from "../helpers/route";
import { createTestQueryClient } from "../helpers/render";
import { queueWork, trackId } from "../helpers/playQueueFixtures";
import { playingTrack } from "./fixtures/playerCore";

vi.mock("../../src/entities/player/model/PlaybackServiceProvider", () => ({
  usePlaybackService: () => ({ playTrackRow: vi.fn(), togglePlay: vi.fn(), playWork: vi.fn() }),
}));
vi.mock("../../src/entities/library/model/libraryNavigationHooks", () => ({
  useLibraryActions: () => ({ clickTag: vi.fn() }),
  useLibraryView: () => null,
}));
vi.mock("../../src/entities/library/model/useLibraryBookmarkMutation", () => ({
  useLibraryBookmarkMutation: () => ({}),
}));

function renderPage(playingWorkId: string) {
  const work = queueWork(1, 2);
  mockApi({
    "GET /api/tags": [],
    "GET /api/tag-prefixes": [],
    "GET /api/works/:id/source": buildWorkEditSnapshotOf(work),
  });
  const store = createStore();
  seedAppMode(store, { workPage: work.id });
  store.set(playerCoreAtom, {
    ...PLAYER_CORE_INITIAL,
    isPlaying: true,
    currentTrack: playingTrack(playingWorkId, 1, { trackId: trackId(1, 0) }),
  });
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(WORK_QUERY_KEYS.detail(work.id), work);
  return render(
    <QueryClientProvider client={queryClient}>
      <JotaiProvider store={store}>
        <WorkPageView />
      </JotaiProvider>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("作品ページの再生中の行", () => {
  it("同じ作品のトラックなら再生中の行になる", async () => {
    const { container } = renderPage("work-1");

    await waitFor(() => expect(container.querySelectorAll(".is-now")).toHaveLength(1));
  });

  it("別の作品の同じトラック ID は再生中の行にならない", async () => {
    const { container } = renderPage("work-2");

    expect(await screen.findByText("w1-t0")).toBeInTheDocument();
    expect(container.querySelectorAll(".is-now")).toHaveLength(0);
  });
});
