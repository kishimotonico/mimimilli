import { describe, expect, it, vi, afterEach } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TooltipHostWrapper } from "../helpers/tooltip";
import { WorkPlayButton } from "../../src/widgets/work-detail/ui/WorkPlayButton";

afterEach(cleanup);

function renderButton(props: Partial<React.ComponentProps<typeof WorkPlayButton>> = {}) {
  return render(
    <WorkPlayButton
      hasResume={false}
      isPlayable={true}
      isLoaded={false}
      isPlaying={false}
      resumeTime="0:00"
      onPlayFromStart={vi.fn()}
      onResume={vi.fn()}
      onTogglePlay={vi.fn()}
      onEnqueue={vi.fn()}
      {...props}
    />,
  );
}

describe("WorkPlayButton", () => {
  it("再生と一時停止を切り替えても、主ボタンは作り直されずフォーカスが残る", () => {
    const props = {
      hasResume: false,
      isPlayable: true,
      isLoaded: true,
      resumeTime: "0:00",
      onPlayFromStart: vi.fn(),
      onResume: vi.fn(),
      onTogglePlay: vi.fn(),
      onEnqueue: vi.fn(),
    };
    const { rerender } = render(<WorkPlayButton {...props} isPlaying={false} />, {
      wrapper: TooltipHostWrapper,
    });
    const main = screen.getByRole("button", { name: "再生を再開" });
    main.focus();

    rerender(<WorkPlayButton {...props} isPlaying={true} />);
    const paused = screen.getByRole("button", { name: "一時停止" });
    expect(paused).toBe(main);
    expect(paused).toHaveFocus();
  });

  it("履歴なし・非ロード: 「最初から再生」を主ボタンに出し、▾にはキューへの追加だけを置く", async () => {
    const onPlayFromStart = vi.fn();
    const onEnqueue = vi.fn();
    const user = userEvent.setup();
    renderButton({ hasResume: false, isLoaded: false, onPlayFromStart, onEnqueue });

    const main = screen.getByRole("button", { name: "最初から再生" });
    expect(screen.getByText("再生")).toBeInTheDocument();

    await user.click(main);
    expect(onPlayFromStart).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "再生メニュー" }));
    expect(screen.queryByRole("menuitem", { name: "最初から再生" })).toBeNull();
    await user.click(screen.getByRole("menuitem", { name: "次に再生" }));
    expect(onEnqueue).toHaveBeenLastCalledWith("next");

    await user.click(screen.getByRole("button", { name: "再生メニュー" }));
    await user.click(screen.getByRole("menuitem", { name: "末尾に追加" }));
    expect(onEnqueue).toHaveBeenLastCalledWith("end");
  });

  it("履歴あり・非ロード: 「続きから再生」を主ボタンに出し、▾から最初から再生を選べる", async () => {
    const onResume = vi.fn();
    const onPlayFromStart = vi.fn();
    const user = userEvent.setup();
    renderButton({
      hasResume: true,
      isLoaded: false,
      resumeTime: "1:23:45",
      onResume,
      onPlayFromStart,
    });

    const main = screen.getByRole("button", { name: "続きから再生" });
    expect(screen.getByText("続きから")).toBeInTheDocument();
    // 時間テキストはボタンに載せない
    expect(screen.queryByText("1:23:45")).toBeNull();

    await user.click(main);
    expect(onResume).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "再生メニュー" }));
    const item = screen.getByRole("menuitem", { name: "最初から再生" });
    expect(item).toBeInTheDocument();
    await user.click(item);
    expect(onPlayFromStart).toHaveBeenCalledTimes(1);
    // メニューはクリックで閉じる
    await waitFor(() =>
      expect(screen.queryByRole("menuitem", { name: "最初から再生" })).toBeNull(),
    );
  });

  it("再生中（ロード中かつisPlaying）: 主ボタンは一時停止トグルになる", async () => {
    const onTogglePlay = vi.fn();
    const user = userEvent.setup();
    renderButton({ hasResume: true, isLoaded: true, isPlaying: true, onTogglePlay });

    const main = screen.getByRole("button", { name: "一時停止" });
    expect(screen.getByText("一時停止")).toBeInTheDocument();

    await user.click(main);
    expect(onTogglePlay).toHaveBeenCalledTimes(1);
  });

  it("一時停止中（ロード中だがisPlaying=false）: 主ボタンは▶に戻りトグルで再開する", async () => {
    const onTogglePlay = vi.fn();
    const user = userEvent.setup();
    renderButton({ hasResume: true, isLoaded: true, isPlaying: false, onTogglePlay });

    const main = screen.getByRole("button", { name: "再生を再開" });
    expect(screen.getByText("再生")).toBeInTheDocument();

    await user.click(main);
    expect(onTogglePlay).toHaveBeenCalledTimes(1);
  });

  it("ロード中は履歴の有無に関わらず▾（最初から再生）を出す", () => {
    renderButton({ hasResume: false, isLoaded: true, isPlaying: true });
    expect(screen.getByRole("button", { name: "再生メニュー" })).toBeInTheDocument();
  });

  it("再生不可（isPlayable=false）: 主ボタンは無効化され▾も出さない", () => {
    renderButton({ isPlayable: false, hasResume: true, isLoaded: false });
    expect(screen.getByRole("button", { name: "最初から再生" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "再生メニュー" })).toBeNull();
  });

  it("▾メニューはEscapeで閉じて▾へフォーカスが戻る", async () => {
    const user = userEvent.setup();
    renderButton({ hasResume: true, isLoaded: false });

    const trigger = screen.getByRole("button", { name: "再生メニュー" });
    await user.click(trigger);
    expect(screen.getByRole("menuitem", { name: "最初から再生" })).toBeInTheDocument();

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    expect(trigger).toHaveFocus();
  });

  it("▾メニューは矢印キーで項目をハイライトする", async () => {
    const user = userEvent.setup();
    renderButton({ hasResume: true, isLoaded: false });

    await user.click(screen.getByRole("button", { name: "再生メニュー" }));
    await user.keyboard("{ArrowDown}");
    const item = screen.getByRole("menuitem", { name: "最初から再生" });
    expect(screen.getByRole("menu")).toHaveAttribute("aria-activedescendant", item.id);
  });
});
