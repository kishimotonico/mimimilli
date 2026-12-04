import { createElement } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { useGlobalShortcuts } from "../../src/features/player/model/useGlobalShortcuts";
import PopupContent from "../../src/features/player/ui/PopupContent";
import {
  PLAYER_CORE_INITIAL,
  playerCurrentTimeAtom,
  playerDurationAtom,
} from "../../src/entities/player/model/atoms";
import { Provider as JotaiProvider, createStore } from "jotai";
import type { PlayerState } from "../../src/features/player/model/usePlayerState";
import type { Track } from "../../src/entities/work/model";
import { buildWorkListItem } from "../helpers/builders";

const work = buildWorkListItem({ id: "work-1", title: "Work 1", totalDurationSec: 120 });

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
    onSetChannelSwap: vi.fn(),
    onSetABPoint: vi.fn(),
    onClearABRepeat: vi.fn(),
    onSetPlaybackRate: vi.fn(),
    onNext: vi.fn(),
    onPrev: vi.fn(),
    onFold: vi.fn(),
    onOpenFocus: vi.fn(),
    onOpenWorkPage: vi.fn(),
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

    const back = screen.getByRole("button", { name: "バー" });
    back.focus();
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    expect(back).toHaveFocus();
  });

  it("⌄でonFoldを、⤢でonOpenFocusを呼び、× と「再生中の作品を表示」は無い", () => {
    const handlers = renderPopup();
    fireEvent.click(screen.getByRole("button", { name: "バー" }));
    fireEvent.click(screen.getByRole("button", { name: "集中モード" }));
    expect(handlers.onFold).toHaveBeenCalledTimes(1);
    expect(handlers.onOpenFocus).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "再生を終える" })).toBeNull();
    expect(screen.queryByRole("button", { name: "再生中の作品を表示" })).toBeNull();
  });

  it("作品の再生では ↗ と作品名で onOpenWorkPage を呼ぶ。ファイル再生ではどちらも無い", () => {
    const handlers = renderPopup({ isFilePlayback: false, currentWork: work });
    fireEvent.click(screen.getByRole("button", { name: "作品ページ" }));
    fireEvent.click(screen.getByRole("button", { name: "Work 1" }));
    expect(handlers.onOpenWorkPage).toHaveBeenCalledTimes(2);
    cleanup();

    renderPopup();
    expect(screen.queryByRole("button", { name: "作品ページ" })).toBeNull();
    expect(screen.getByText("ファイル").tagName).not.toBe("BUTTON");
  });

  it("再生オプションで A・B の設定と解除、左右の入れ替えができる", async () => {
    const user = userEvent.setup();
    const handlers = renderPopup();
    const trigger = screen.getByRole("button", { name: "再生オプション" });
    expect(trigger).not.toHaveClass("is-on");

    await user.click(trigger);
    expect(screen.getByRole("menuitem", { name: "解除" })).toHaveAttribute("data-disabled");
    await user.click(screen.getByRole("menuitem", { name: /A を設定/ }));
    expect(handlers.onSetABPoint).toHaveBeenLastCalledWith("a");
    expect(screen.getByRole("menu")).toBeInTheDocument();
    await user.click(screen.getByRole("menuitem", { name: /B を設定/ }));
    expect(handlers.onSetABPoint).toHaveBeenLastCalledWith("b");
    await user.click(screen.getByRole("menuitemcheckbox", { name: "左右を入れ替え" }));
    expect(handlers.onSetChannelSwap).toHaveBeenCalledWith(true);
  });

  it("再生オプションのトリガーで Space を押すと、メニューは開かず再生を切り替える。Enter では開く", async () => {
    const user = userEvent.setup();
    const onToggle = vi.fn();
    function Shortcuts() {
      useGlobalShortcuts({ onTogglePlay: onToggle, onSeekRelative: vi.fn(), isActive: true });
      return null;
    }
    renderPopup();
    render(createElement(Shortcuts));
    const trigger = screen.getByRole("button", { name: "再生オプション" });

    trigger.focus();
    await user.keyboard(" ");
    expect(onToggle).toHaveBeenCalledOnce();
    expect(screen.queryByRole("menu")).toBeNull();

    await user.keyboard("{Enter}");
    expect(screen.getByRole("menu")).toBeInTheDocument();
  });

  it("A-B か入れ替えが有効なあいだは再生オプションが点灯し、シークに A・B の印が出る", async () => {
    const user = userEvent.setup();
    const handlers = renderPopup({ abRepeat: { a: 10, b: 40 } });
    expect(screen.getByRole("button", { name: "再生オプション" })).toHaveClass("is-on");
    expect(screen.getByText("A")).toBeInTheDocument();
    expect(screen.getByText("B")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "再生オプション" }));
    await user.click(screen.getByRole("menuitem", { name: "解除" }));
    expect(handlers.onClearABRepeat).toHaveBeenCalledTimes(1);
    cleanup();

    renderPopup({ channelSwap: true });
    expect(screen.getByRole("button", { name: "再生オプション" })).toHaveClass("is-on");
  });
});
