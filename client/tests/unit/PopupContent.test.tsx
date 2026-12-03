import { createElement } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import PopupContent from "../../src/features/player/ui/PopupContent";
import {
  PLAYER_CORE_INITIAL,
  playerCurrentTimeAtom,
  playerDurationAtom,
} from "../../src/entities/player/model/atoms";
import { Provider as JotaiProvider, createStore } from "jotai";
import type { PlayerState } from "../../src/features/player/model/usePlayerState";
import type { Track } from "../../src/entities/work/model";

const track: Track = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  title: "Track 1",
  file: "audio/track-1.wav",
};

const track2: Track = {
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  title: "Track 2",
  file: "audio/track-2.wav",
};

const track3: Track = {
  id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  title: "Track 3",
  file: "audio/track-3.wav",
};

function buildState(overrides: Partial<PlayerState> = {}): PlayerState {
  return {
    ...PLAYER_CORE_INITIAL,
    isPlaying: false,
    isFilePlayback: true,
    tracks: [track],
    currentTrackIndex: 0,
    volume: 50,
    ...overrides,
  };
}

function renderPopup(
  overrides: Partial<PlayerState> = {},
  propOverrides: Record<string, unknown> = {},
) {
  const store = createStore();
  store.set(playerCurrentTimeAtom, 0);
  store.set(playerDurationAtom, 100);

  const handlers = {
    onTogglePlay: vi.fn(),
    onSeek: vi.fn(),
    onSeekRelative: vi.fn(),
    onSetVolume: vi.fn(),
    onSetLoop: vi.fn(),
    onSetPlaybackRate: vi.fn(),
    onNext: vi.fn(),
    onPrev: vi.fn(),
    onFold: vi.fn(),
    onOpenNowPlaying: vi.fn(),
    onShowPlayingWork: vi.fn(),
    onStop: vi.fn(),
    onRetryError: vi.fn(),
    onDismissError: vi.fn(),
  };

  render(
    createElement(
      JotaiProvider,
      { store },
      createElement(PopupContent, {
        state: buildState(overrides),
        ...handlers,
        ...propOverrides,
      }),
    ),
  );
  return handlers;
}

describe("PopupContent", () => {
  it("ミュートボタンは存在しない", () => {
    renderPopup();
    expect(screen.queryByRole("button", { name: /ミュート/ })).not.toBeInTheDocument();
  });

  it("再生/一時停止ボタンでonTogglePlayを呼ぶ", () => {
    const handlers = renderPopup({ isPlaying: false });
    fireEvent.click(screen.getByRole("button", { name: "再生" }));
    expect(handlers.onTogglePlay).toHaveBeenCalledTimes(1);
  });

  it("前後トラックボタンでonPrev/onNextを呼ぶ", () => {
    const handlers = renderPopup({ tracks: [track, track2, track3], currentTrackIndex: 1 });
    fireEvent.click(screen.getByRole("button", { name: "前のトラック" }));
    fireEvent.click(screen.getByRole("button", { name: "次のトラック" }));
    expect(handlers.onPrev).toHaveBeenCalledTimes(1);
    expect(handlers.onNext).toHaveBeenCalledTimes(1);
  });

  it("先頭/末尾トラックでは前後ボタンが無効になる", () => {
    renderPopup({ tracks: [track, track2, track3], currentTrackIndex: 0 });
    expect(screen.getByRole("button", { name: "前のトラック" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "次のトラック" })).not.toBeDisabled();
  });

  it("ループボタンでonSetLoopをトグルする", () => {
    const handlers = renderPopup({ loop: false });
    fireEvent.click(screen.getByRole("button", { name: "ループ" }));
    expect(handlers.onSetLoop).toHaveBeenCalledWith(true);
  });

  it("±10秒ボタンでonSeekRelativeを呼ぶ", () => {
    const handlers = renderPopup();
    fireEvent.click(screen.getByRole("button", { name: "10秒戻る" }));
    fireEvent.click(screen.getByRole("button", { name: "10秒進む" }));
    expect(handlers.onSeekRelative).toHaveBeenCalledWith(-10);
    expect(handlers.onSeekRelative).toHaveBeenCalledWith(10);
  });

  it("音量スライダーはキーで1刻み・Shiftで10刻みに動く", async () => {
    const user = userEvent.setup();
    const handlers = renderPopup({ volume: 50 });
    screen.getByRole("slider", { name: "音量" }).focus();
    await user.keyboard("{ArrowRight}");
    expect(handlers.onSetVolume).toHaveBeenLastCalledWith(51);
    await user.keyboard("{Shift>}{ArrowRight}{/Shift}");
    expect(handlers.onSetVolume).toHaveBeenLastCalledWith(60);
  });

  it("再生速度ピルでメニューを開き選択できる", async () => {
    const handlers = renderPopup({ playbackRate: 1 });
    await userEvent.click(screen.getByRole("button", { name: /^再生速度/ }));
    await userEvent.click(screen.getByRole("menuitemradio", { name: "1.5×" }));
    expect(handlers.onSetPlaybackRate).toHaveBeenCalledWith(1.5);
  });

  it("速度メニューを開いている間は±10秒ボタンを隠し、閉じると戻す", async () => {
    renderPopup({ playbackRate: 1 });
    expect(screen.getByRole("button", { name: "10秒戻る" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "10秒進む" })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /^再生速度/ }));
    expect(screen.queryByRole("button", { name: "10秒戻る" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "10秒進む" })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("menuitemradio", { name: "1.5×" }));
    expect(screen.getByRole("button", { name: "10秒戻る" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "10秒進む" })).toBeInTheDocument();
  });

  it("再生速度メニューは、フォーカスが外へ移っても移動先のフォーカスを保って閉じる", async () => {
    renderPopup({ playbackRate: 1 });
    await userEvent.click(screen.getByRole("button", { name: /^再生速度/ }));
    expect(screen.getByRole("menu")).toBeInTheDocument();

    const back = screen.getByRole("button", { name: "再生を停止" });
    back.focus();
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    expect(back).toHaveFocus();
  });

  it("停止ボタンでonStopを、バーへ戻るでonFoldを、⤢でonOpenNowPlayingを呼ぶ", () => {
    const handlers = renderPopup();
    fireEvent.click(screen.getByRole("button", { name: "再生を停止" }));
    fireEvent.click(screen.getByRole("button", { name: "バーへ戻る" }));
    fireEvent.click(screen.getByRole("button", { name: "再生中を開く" }));
    expect(handlers.onStop).toHaveBeenCalledTimes(1);
    expect(handlers.onFold).toHaveBeenCalledTimes(1);
    expect(handlers.onOpenNowPlaying).toHaveBeenCalledTimes(1);
  });
});
