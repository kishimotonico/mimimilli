import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { buildWork } from "../helpers/builders";
import { createTestQueryClient } from "../helpers/render";
import { playingTrack as playingTrackFixture } from "./fixtures/playerCore";
import { WORK_QUERY_KEYS } from "../../src/entities/work/queryKeys";
import { Provider as JotaiProvider, createStore } from "jotai";
import { afterEach, describe, expect, it, vi } from "vitest";
import FocusMode from "../../src/features/player/ui/FocusMode";
import { PLAYER_CORE_INITIAL, playerCoreAtom } from "../../src/entities/player/model/atoms";
import { FOCUS_IDLE_MS } from "../../src/features/player/model/useFocusIdle";
import { seedRoute } from "../helpers/route";

const playerActions = {
  togglePlay: vi.fn(),
  next: vi.fn(),
  previous: vi.fn(),
  seek: vi.fn(),
  seekRelative: vi.fn(),
  setVolume: vi.fn(),
  setRepeat: vi.fn(),
  setChannelSwap: vi.fn(),
  setAbPoint: vi.fn(),
  clearAb: vi.fn(),
};

vi.mock("../../src/entities/player/model/PlaybackServiceProvider", () => ({
  usePlaybackService: () => playerActions,
}));

function playingTrack(n: number) {
  return playingTrackFixture("work-1", n, { workTitle: "Work 1" });
}

function baseCoreState() {
  return {
    ...PLAYER_CORE_INITIAL,
    currentTrack: playingTrack(1),
  };
}

function renderFocusMode() {
  const store = createStore();
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(
    WORK_QUERY_KEYS.detail("work-1"),
    buildWork({ id: "work-1", title: "Work 1" }),
  );
  store.set(playerCoreAtom, baseCoreState());
  seedRoute(store, (route) => ({ ...route, layer: { kind: "focus" } }));
  const { container } = render(
    <QueryClientProvider client={queryClient}>
      <JotaiProvider store={store}>
        <FocusMode />
      </JotaiProvider>
    </QueryClientProvider>,
  );
  const miniControls = container.querySelector(".mle-focus__minicontrols");
  if (!(miniControls instanceof HTMLElement)) throw new Error("mini controls not found");
  return { store, miniControls };
}

describe("集中モードの音量スライダー", () => {
  afterEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("スライダーのクリックは集中モードの面の再生/一時停止へ伝わらない", () => {
    const { miniControls } = renderFocusMode();

    fireEvent.click(within(miniControls).getByRole("slider", { name: "音量", hidden: true }));

    expect(playerActions.togglePlay).not.toHaveBeenCalled();
  });
});

describe("集中モードのミニコントロールのidleフェード", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("無操作が既定時間続くとフェードし、マウス操作で復帰する", () => {
    vi.useFakeTimers();
    const { miniControls } = renderFocusMode();

    expect(miniControls).not.toHaveClass("is-idle");

    act(() => {
      vi.advanceTimersByTime(FOCUS_IDLE_MS + 100);
    });
    expect(miniControls).toHaveClass("is-idle");
    expect(miniControls).toHaveAttribute("aria-hidden", "true");

    act(() => {
      fireEvent.mouseMove(window);
    });
    expect(miniControls).not.toHaveClass("is-idle");
  });

  it("トラック切替では再表示されない（出るボタン・タイトルとは異なるreset規則）", () => {
    vi.useFakeTimers();
    const { store, miniControls } = renderFocusMode();
    const toggle = screen.getByRole("button", { name: "集中モードを出る" });

    act(() => {
      vi.advanceTimersByTime(FOCUS_IDLE_MS + 100);
    });
    expect(miniControls).toHaveClass("is-idle");
    expect(toggle).toHaveClass("is-idle");

    act(() => {
      store.set(playerCoreAtom, { ...baseCoreState(), currentTrack: playingTrack(2) });
    });

    // 出るボタン・タイトルはトラック切替で再表示されるが、ミニコントロールは対象外。
    expect(toggle).not.toHaveClass("is-idle");
    expect(miniControls).toHaveClass("is-idle");
  });
});
