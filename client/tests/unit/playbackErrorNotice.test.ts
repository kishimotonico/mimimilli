import { createElement } from "react";
import { expectTooltip, TooltipHostWrapper } from "../helpers/tooltip";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { PlaybackError } from "../../src/entities/player/model/playbackMachine";
import PlaybackErrorNotice from "../../src/features/player/ui/PlaybackErrorNotice";

const playbackError: PlaybackError = {
  kind: "engine",
  error: { source: "play", name: "NotAllowedError", message: "play() failed" },
};

describe("PlaybackErrorNotice", () => {
  it("error が null のときは何も描画しない", () => {
    const { container } = render(createElement(PlaybackErrorNotice, { error: null }));
    expect(container).toBeEmptyDOMElement();
  });

  it("error があるときラベルを表示し、ホバーで詳細を出す", async () => {
    render(createElement(PlaybackErrorNotice, { error: playbackError, className: "test-error" }), {
      wrapper: TooltipHostWrapper,
    });

    const label = screen.getByText("ブラウザにより再生がブロックされました");
    const notice = label.closest("output");
    expect(notice).not.toBeNull();
    expect(notice).toHaveClass("test-error");
    await expectTooltip(label, "play() failed (NotAllowedError)");
  });

  it("onRetry/onDismissを渡すと再試行・閉じるボタンを表示する", () => {
    const onRetry = vi.fn();
    const onDismiss = vi.fn();
    render(
      createElement(PlaybackErrorNotice, {
        error: playbackError,
        onRetry,
        onDismiss,
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: "再試行" }));
    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
