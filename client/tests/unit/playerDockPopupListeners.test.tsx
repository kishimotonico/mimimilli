import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider, createStore } from "jotai";
import { describe, expect, it, vi } from "vitest";
import PlayerDock from "../../src/features/player/ui/PlayerDock";
import { LibraryNavigationProvider } from "../../src/entities/library/ui/LibraryNavigationProvider";
import { PLAYER_CORE_INITIAL, playerCoreAtom } from "../../src/entities/player/model/atoms";
import { playerUiModeAtom } from "../../src/features/player/model/playerPresentationAtoms";
import { createSmartFolderQueryClient } from "../helpers/smartFolders";
import { playingTrack, seedPlayingWork } from "./fixtures/playerCore";

// PopupContent はモックしない: 退出中に開いていた再生速度メニューが
// 閉じることを実物のコンポーネントで検証する。
vi.mock("../../src/features/player/ui/BarContent", () => ({
  default: ({ onSwitchToPopup }: { onSwitchToPopup: () => void }) => (
    <button type="button" onClick={onSwitchToPopup}>
      ポップアップへ
    </button>
  ),
}));

vi.mock("../../src/entities/player/model/PlaybackServiceProvider", () => ({
  usePlaybackService: () => ({
    togglePlay: vi.fn(),
    next: vi.fn(),
    previous: vi.fn(),
    seek: vi.fn(),
    seekRelative: vi.fn(),
    setVolume: vi.fn(),
    setRepeat: vi.fn(),
    setPlaybackRate: vi.fn(),
  }),
}));

function renderPlayerDock() {
  const store = createStore();
  store.set(playerCoreAtom, {
    ...PLAYER_CORE_INITIAL,
    currentTrack: playingTrack("work-1", 1, { workTitle: "Work 1" }),
  });
  store.set(playerUiModeAtom, "popup");
  return render(
    <QueryClientProvider client={seedPlayingWork(createSmartFolderQueryClient())}>
      <JotaiProvider store={store}>
        <LibraryNavigationProvider>
          <PlayerDock />
        </LibraryNavigationProvider>
      </JotaiProvider>
    </QueryClientProvider>,
  );
}

describe("PlayerDock popup: 再生速度メニューの閉じ操作", () => {
  it("表示中はEscapeで再生速度メニューが閉じる", async () => {
    renderPlayerDock();
    await userEvent.click(screen.getByRole("button", { name: /^再生速度/ }));
    expect(screen.getByRole("menu")).toBeInTheDocument();

    await userEvent.keyboard("{Escape}");

    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  });

  it("バーへ戻ると、開いていた再生速度メニューも閉じる", async () => {
    renderPlayerDock();
    await userEvent.click(screen.getByRole("button", { name: /^再生速度/ }));
    expect(screen.getByRole("menu")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "バー" }));

    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  });
});
