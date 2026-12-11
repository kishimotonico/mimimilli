import { createElement } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider as JotaiProvider, createStore } from "jotai";
import { describe, expect, it, vi } from "vitest";
import { PLAYER_CORE_INITIAL, type PlayerCoreState } from "../../src/entities/player/model/atoms";
import BarContent from "../../src/features/player/ui/BarContent";
import { createTestQueryClient } from "../helpers/render";
import { nowPlayingOf, playingTrack } from "./fixtures/playerCore";

vi.mock(import("../../src/entities/player/model/usePlayWork"), () => ({
  usePlayWork: () => ({
    playWork: vi.fn(),
    resumeWork: vi.fn(),
    playTrack: vi.fn(),
    enqueueRefs: vi.fn(),
    playFiles: vi.fn(),
  }),
}));

function renderBar(trackIndex: number) {
  const currentTrack = playingTrack("work-1", trackIndex + 1, {
    workTitle: "Work 1",
    canNext: trackIndex < 1,
  });
  const state: PlayerCoreState = {
    ...PLAYER_CORE_INITIAL,
    currentTrack,
    isPlaying: true,
  };
  const now = nowPlayingOf(currentTrack);
  const handlers = {
    onTogglePlay: vi.fn(),
    onNext: vi.fn(),
    onPrev: vi.fn(),
    onSeek: vi.fn(),
    onSwitchToPopup: vi.fn(),
    onOpenFocus: vi.fn(),
    onOpenWorkPage: vi.fn(),
    onSetVolume: vi.fn(),
    onStop: vi.fn(),
    onRetryError: vi.fn(),
    onDismissError: vi.fn(),
  };

  render(
    createElement(
      QueryClientProvider,
      { client: createTestQueryClient() },
      createElement(
        JotaiProvider,
        { store: createStore() },
        createElement(BarContent, { state, now, ...handlers }),
      ),
    ),
  );

  return handlers;
}

describe("BarContent", () => {
  it("先頭トラックでも前は押せ、次のトラックへ移動できる", () => {
    const { onNext, onPrev, onSwitchToPopup } = renderBar(0);
    const previousButton = screen.getByRole("button", { name: "前のトラック" });
    const nextButton = screen.getByRole("button", { name: "次のトラック" });

    expect(previousButton).toBeEnabled();
    expect(nextButton).toBeEnabled();

    fireEvent.click(previousButton);
    fireEvent.click(nextButton);

    expect(onPrev).toHaveBeenCalledTimes(1);
    expect(onNext).toHaveBeenCalledTimes(1);
    expect(onSwitchToPopup).not.toHaveBeenCalled();
  });

  it("末尾トラックでは次を無効化し、前のトラックへ移動できる", () => {
    const { onNext, onPrev, onSwitchToPopup } = renderBar(1);
    const previousButton = screen.getByRole("button", { name: "前のトラック" });
    const nextButton = screen.getByRole("button", { name: "次のトラック" });

    expect(previousButton).toBeEnabled();
    expect(nextButton).toBeDisabled();

    fireEvent.click(previousButton);
    fireEvent.click(nextButton);

    expect(onPrev).toHaveBeenCalledTimes(1);
    expect(onNext).not.toHaveBeenCalled();
    expect(onSwitchToPopup).not.toHaveBeenCalled();
  });

  it("⌃でポップアップへ切り替わる", () => {
    const { onSwitchToPopup } = renderBar(0);

    fireEvent.click(screen.getByRole("button", { name: "ポップアップ" }));

    expect(onSwitchToPopup).toHaveBeenCalledTimes(1);
  });

  it("⤢・×・作品名は、ポップアップへ切り替えずにそれぞれの操作を呼ぶ", () => {
    const { onStop, onOpenFocus, onOpenWorkPage, onSwitchToPopup } = renderBar(0);

    fireEvent.click(screen.getByRole("button", { name: "集中モード" }));
    fireEvent.click(screen.getByRole("button", { name: "再生を終える" }));
    fireEvent.click(screen.getByRole("button", { name: "Work 1" }));

    expect(onOpenFocus).toHaveBeenCalledTimes(1);
    expect(onStop).toHaveBeenCalledTimes(1);
    expect(onOpenWorkPage).toHaveBeenCalledTimes(1);
    expect(onSwitchToPopup).not.toHaveBeenCalled();
  });

  it("音量ポップオーバーは現在値を数値で表示する", async () => {
    renderBar(0);
    await userEvent.click(screen.getByRole("button", { name: "音量 75%" }));

    expect(screen.getByText("75")).toBeInTheDocument();
  });

  it("音量ボタンはデフォルトで単体表示され、クリックするとスライダーのポップオーバーが開く", async () => {
    renderBar(0);
    const volumeButton = screen.getByRole("button", { name: "音量 75%" });

    expect(screen.queryByRole("slider", { name: "音量" })).toBeNull();

    await userEvent.click(volumeButton);

    expect(screen.getByRole("slider", { name: "音量" })).toBeInTheDocument();
  });

  it("音量ポップオーバーを開くとサムにフォーカスが入る", async () => {
    renderBar(0);
    await userEvent.click(screen.getByRole("button", { name: "音量 75%" }));

    await waitFor(() => expect(screen.getByRole("slider", { name: "音量" })).toHaveFocus());
  });

  it("音量スライダーはキーで操作でき onSetVolume が呼ばれる", async () => {
    const user = userEvent.setup();
    const { onSetVolume } = renderBar(0);
    await user.click(screen.getByRole("button", { name: "音量 75%" }));
    await waitFor(() => expect(screen.getByRole("slider", { name: "音量" })).toHaveFocus());

    await user.keyboard("{ArrowLeft}");
    expect(onSetVolume).toHaveBeenLastCalledWith(74);
    await user.keyboard("{Shift>}{ArrowLeft}{/Shift}");
    expect(onSetVolume).toHaveBeenLastCalledWith(65);
    await user.keyboard("{PageUp}");
    expect(onSetVolume).toHaveBeenLastCalledWith(85);
    await user.keyboard("{ArrowUp}");
    expect(onSetVolume).toHaveBeenLastCalledWith(76);
    await user.keyboard("{ArrowDown}");
    expect(onSetVolume).toHaveBeenLastCalledWith(74);
    await user.keyboard("{Home}");
    expect(onSetVolume).toHaveBeenLastCalledWith(0);
    await user.keyboard("{End}");
    expect(onSetVolume).toHaveBeenLastCalledWith(100);
  });

  it("Escapeキーで音量ポップオーバーを閉じる", async () => {
    const user = userEvent.setup();
    renderBar(0);
    const volumeButton = screen.getByRole("button", { name: "音量 75%" });
    await user.click(volumeButton);
    expect(screen.getByRole("slider", { name: "音量" })).toBeInTheDocument();

    await user.keyboard("{Escape}");

    await waitFor(() => expect(screen.queryByRole("slider", { name: "音量" })).toBeNull());
  });
});
