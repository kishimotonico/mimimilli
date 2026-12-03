import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { expect, vi } from "vitest";
import TooltipHost from "../../src/shared/ui/tooltip/TooltipHost";

/** render の `wrapper` に渡す。ツールチップを検査するテストだけが使う */
export function TooltipHostWrapper({ children }: { children: ReactNode }) {
  return <TooltipHost>{children}</TooltipHost>;
}

/** ホバーして開くまで進め、ツールチップの文言を検査して閉じきる（無効なボタンも対象） */
export async function expectTooltip(trigger: HTMLElement, text: string) {
  const ownsTimers = !vi.isFakeTimers();
  if (ownsTimers) vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    const user = userEvent.setup({
      advanceTimers: vi.advanceTimersByTime,
      pointerEventsCheck: 0,
    });
    await user.hover(trigger);
    await act(() => vi.advanceTimersByTimeAsync(500));
    expect(screen.getByRole("tooltip")).toHaveTextContent(text.replace(/\s+/g, " "));
    expect(trigger).toHaveAttribute("data-current");
    await user.unhover(trigger);
    await act(() => vi.advanceTimersByTimeAsync(300));
    await waitFor(() => expect(screen.queryByRole("tooltip")).toBeNull());
  } finally {
    if (ownsTimers) vi.useRealTimers();
  }
}
