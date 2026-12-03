import { act, fireEvent, render, screen } from "@testing-library/react";
import { Provider as JotaiProvider, createStore } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import GlobalToast from "../../src/app/ui/GlobalToast";
import {
  TOAST_ACTION_AUTO_DISMISS_MS,
  TOAST_AUTO_DISMISS_MS,
  useToast,
  type UseToastResult,
} from "../../src/shared/ui/useToast";

let toast!: UseToastResult;
function Issuer() {
  toast = useToast();
  return null;
}

function renderHost() {
  return render(
    <JotaiProvider store={createStore()}>
      <GlobalToast />
      <Issuer />
    </JotaiProvider>,
  );
}

const flush = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
const texts = () => screen.queryAllByRole("status").map((el) => el.textContent);

describe("トースト", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("本文を出し、押せるのはトースト本体だけ（group は body 直下）", async () => {
    renderHost();
    act(() => toast.show({ message: "書き出しに失敗しました", variant: "error" }));
    await flush();

    const root = screen.getByRole("status");
    expect(root).toHaveTextContent("書き出しに失敗しました");
    expect(root.closest("[data-part=group]")?.parentElement).toBe(document.body);
  });

  it("action無しは5秒、action付きは10秒で閉じる", async () => {
    renderHost();
    act(() => {
      toast.show({ message: "通知", variant: "info" });
    });
    await flush(TOAST_AUTO_DISMISS_MS - 100);
    expect(texts().join()).toContain("通知");
    await flush(100 + 500);
    expect(texts()).toEqual([]);

    act(() =>
      toast.show({
        message: "操作",
        variant: "success",
        actionLabel: "元に戻す",
        onAction: vi.fn(),
      }),
    );
    await flush(TOAST_AUTO_DISMISS_MS + 500);
    expect(texts().join()).toContain("操作");
    await flush(TOAST_ACTION_AUTO_DISMISS_MS - TOAST_AUTO_DISMISS_MS + 500);
    expect(texts()).toEqual([]);
  });

  it("error は自動では閉じず、閉じるボタンで閉じる", async () => {
    renderHost();
    act(() => toast.error("失敗しました"));
    await flush(TOAST_ACTION_AUTO_DISMISS_MS * 3);
    expect(texts().join()).toContain("失敗しました");

    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    await flush(500);
    expect(texts()).toEqual([]);
  });

  it("hover と focus の間は寿命が止まり、離れると残りから再開する", async () => {
    renderHost();
    act(() => toast.show({ message: "通知", variant: "info" }));
    await flush(TOAST_AUTO_DISMISS_MS - 1000);

    const group = screen.getByRole("status").closest("[data-part=group]")!;
    fireEvent.mouseEnter(group);
    await flush(TOAST_AUTO_DISMISS_MS * 2);
    expect(texts().join()).toContain("通知");

    fireEvent.mouseLeave(group);
    await flush(500);
    expect(texts().join()).toContain("通知");
    await flush(1000);
    expect(texts()).toEqual([]);

    act(() => toast.show({ message: "通知2", variant: "info" }));
    await flush(0);
    fireEvent.focus(screen.getByRole("status"));
    await flush(TOAST_AUTO_DISMISS_MS * 2);
    expect(texts().join()).toContain("通知2");
    fireEvent.blur(screen.getByRole("status"));
    await flush(TOAST_AUTO_DISMISS_MS + 500);
    expect(texts()).toEqual([]);
  });

  it("ページが隠れている間は寿命が止まる", async () => {
    renderHost();
    act(() => toast.show({ message: "通知", variant: "info" }));
    await flush(1000);

    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    await flush(TOAST_AUTO_DISMISS_MS * 2);
    expect(texts().join()).toContain("通知");

    visibility.mockReturnValue("visible");
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    await flush(TOAST_AUTO_DISMISS_MS + 500);
    expect(texts()).toEqual([]);
    visibility.mockRestore();
  });
});
