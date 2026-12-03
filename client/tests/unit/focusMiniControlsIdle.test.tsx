import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { buildWorkListItem } from "../helpers/builders";
import { Provider as JotaiProvider, createStore } from "jotai";
import { afterEach, describe, expect, it, vi } from "vitest";
import FocusMode from "../../src/features/player/ui/FocusMode";
import { PLAYER_CORE_INITIAL, playerCoreAtom } from "../../src/entities/player/model/atoms";
import { FOCUS_IDLE_MS } from "../../src/features/player/model/useFocusIdle";
import { seedRoute } from "../helpers/route";

const playerActions = {
  togglePlay: vi.fn(),
  nextTrack: vi.fn(),
  prevTrack: vi.fn(),
  seek: vi.fn(),
  seekRelative: vi.fn(),
  setVolume: vi.fn(),
  setLoop: vi.fn(),
  setChannelSwap: vi.fn(),
  setTrackIndex: vi.fn(),
  setABPoint: vi.fn(),
  setABPointAt: vi.fn(),
  clearABRepeat: vi.fn(),
};

vi.mock("../../src/entities/player/model/usePlayerActions", () => ({
  usePlayerActions: () => playerActions,
}));

function baseCoreState() {
  return {
    ...PLAYER_CORE_INITIAL,
    currentTrackIndex: 0,
    currentWork: buildWorkListItem({
      id: "work-1",
      title: "Work 1",
      totalDurationSec: 120,
      trackCount: 2,
    }),
    tracks: [
      { id: "track-1", title: "Track 1", file: "audio/track-1.wav" },
      { id: "track-2", title: "Track 2", file: "audio/track-2.wav" },
    ],
  };
}

function renderFocusMode() {
  const store = createStore();
  store.set(playerCoreAtom, baseCoreState());
  seedRoute(store, (route) => ({ ...route, layer: { kind: "focus" } }));
  const { container } = render(
    <JotaiProvider store={store}>
      <FocusMode />
    </JotaiProvider>,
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
      store.set(playerCoreAtom, { ...baseCoreState(), currentTrackIndex: 1 });
    });

    // 出るボタン・タイトルはトラック切替で再表示されるが、ミニコントロールは対象外。
    expect(toggle).not.toHaveClass("is-idle");
    expect(miniControls).toHaveClass("is-idle");
  });
});
