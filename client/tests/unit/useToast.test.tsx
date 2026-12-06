import { useEffect } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Provider as JotaiProvider, createStore } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import GlobalToast from "../../src/app/ui/GlobalToast";
import { silenceConsoleError } from "../helpers/console";
import {
  TOAST_ACTION_AUTO_DISMISS_MS,
  TOAST_AUTO_DISMISS_MS,
  useToast,
  type UseToastResult,
} from "../../src/shared/ui/useToast";

/** 発行元をいくつでも作れるハーネス。`issuers[name]` が各発行元の useToast */
const issuers: Record<string, UseToastResult> = {};
function Issuer({ name }: { name: string }) {
  issuers[name] = useToast();
  return null;
}

function renderHost(names: string[], withHost = true) {
  const ui = (list: string[]) => (
    <JotaiProvider store={createStore()}>
      {withHost && <GlobalToast />}
      {list.map((name) => (
        <Issuer key={name} name={name} />
      ))}
    </JotaiProvider>
  );
  const view = render(ui(names));
  return { ...view, setIssuers: (next: string[]) => view.rerender(ui(next)) };
}

const flush = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
const texts = () => screen.queryAllByRole("status").map((el) => el.textContent ?? "");

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("同時表示", () => {
  it("エラーが出ていても、別の発行元の取り消しが並んで出て、押すと呼ばれる", async () => {
    renderHost(["a", "b"]);
    const onAction = vi.fn();
    act(() => {
      issuers.a!.error("保存できませんでした");
      issuers.b!.show({
        message: "削除しました",
        variant: "success",
        actionLabel: "元に戻す",
        onAction,
      });
    });
    await flush();

    expect(texts().join()).toContain("保存できませんでした");
    expect(texts().join()).toContain("削除しました");
    fireEvent.click(screen.getByRole("button", { name: "元に戻す" }));
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it("同じ発行元のエラーと通常の通知は置き換え合わない", async () => {
    renderHost(["a"]);
    act(() => {
      issuers.a!.show({
        message: "削除しました",
        variant: "success",
        actionLabel: "元に戻す",
        onAction: vi.fn(),
      });
      issuers.a!.error("別の保存に失敗しました");
    });
    await flush();

    expect(texts()).toHaveLength(2);
  });

  it("最大3件で、あふれた分は先に消えたあとに出る", async () => {
    renderHost(["a", "b", "c", "d"]);
    act(() => {
      for (const name of ["a", "b", "c", "d"]) {
        issuers[name]!.show({ message: `通知${name}`, variant: "info" });
      }
    });
    await flush();
    expect(texts()).toHaveLength(3);
    expect(texts().join()).not.toContain("通知d");

    await flush(TOAST_AUTO_DISMISS_MS + 500);
    expect(texts().join()).toContain("通知d");
  });
});

describe("同じ発行元の再発行", () => {
  it("新しく積まずに置き換わり、寿命を取り直し、前の action は残らない", async () => {
    renderHost(["a"]);
    act(() =>
      issuers.a!.show({
        message: "一回目",
        variant: "success",
        actionLabel: "元に戻す",
        onAction: vi.fn(),
      }),
    );
    await flush(TOAST_ACTION_AUTO_DISMISS_MS - 1000);

    act(() => issuers.a!.show({ message: "二回目", variant: "info" }));
    await flush();
    expect(texts()).toEqual(["二回目"]);

    await flush(TOAST_AUTO_DISMISS_MS - 500);
    expect(texts()).toEqual(["二回目"]);
    await flush(1000);
    expect(texts()).toEqual([]);
  });

  it("action を押した直後の再発行も表示される", async () => {
    renderHost(["a"]);
    act(() =>
      issuers.a!.show({
        message: "削除しました",
        variant: "success",
        actionLabel: "元に戻す",
        onAction: vi.fn(),
      }),
    );
    await flush();

    fireEvent.click(screen.getByRole("button", { name: "元に戻す" }));
    act(() => issuers.a!.show({ message: "戻しました", variant: "success" }));
    await flush(50);
    expect(texts().join()).toContain("戻しました");

    await flush(1000);
    expect(texts()).toEqual(["戻しました"]);
  });
});

describe("アンマウント時の寿命", () => {
  it("既定では発行元のアンマウントで取り下げられる", async () => {
    const { setIssuers } = renderHost(["a"]);
    act(() => issuers.a!.show({ message: "通知", variant: "info" }));
    await flush();
    expect(texts()).toHaveLength(1);

    setIssuers([]);
    await flush(500);
    expect(texts()).toEqual([]);
  });

  it("dismissOnUnmount:false なら発行元がアンマウントしても残る", async () => {
    const { setIssuers } = renderHost(["a"]);
    act(() =>
      issuers.a!.show({
        message: "通知",
        variant: "info",
        dismissOnUnmount: false,
      }),
    );
    await flush();

    setIssuers([]);
    await flush(500);
    expect(texts()).toHaveLength(1);
  });
});

describe("onDismiss を呼ぶ契機", () => {
  async function shown(request: Parameters<UseToastResult["show"]>[0]) {
    renderHost(["a"]);
    act(() => issuers.a!.show(request));
    await flush();
  }

  it("寿命で閉じたとき", async () => {
    const onDismiss = vi.fn();
    await shown({ message: "通知", variant: "info", onDismiss });
    await flush(TOAST_AUTO_DISMISS_MS + 100);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("閉じるボタンで閉じたとき（action では呼ばない）", async () => {
    const onDismiss = vi.fn();
    await shown({ message: "通知", variant: "error", onDismiss });
    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    await flush();
    expect(onDismiss).toHaveBeenCalledTimes(1);

    const onDismissAction = vi.fn();
    act(() =>
      issuers.a!.show({
        message: "操作",
        variant: "success",
        actionLabel: "元に戻す",
        onAction: vi.fn(),
        onDismiss: onDismissAction,
      }),
    );
    await flush();
    fireEvent.click(screen.getByRole("button", { name: "元に戻す" }));
    await flush();
    expect(onDismissAction).not.toHaveBeenCalled();
  });

  it("Esc で閉じたとき", async () => {
    const onDismiss = vi.fn();
    await shown({ message: "通知", variant: "error", onDismiss });

    fireEvent.keyDown(screen.getByRole("status"), { key: "Escape" });
    await flush();
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("dismiss・再発行・アンマウントの取り下げでは呼ばない", async () => {
    const onDismiss = vi.fn();
    await shown({ message: "一回目", variant: "info", onDismiss });
    act(() => issuers.a!.show({ message: "二回目", variant: "info" }));
    await flush(500);
    act(() => issuers.a!.dismiss());
    await flush(500);
    expect(onDismiss).not.toHaveBeenCalled();
  });
});

describe("React の描画中の発行", () => {
  it("effect の中で出しても、取り下げても、flushSync の警告を出さない", async () => {
    const consoleError = silenceConsoleError();
    function EffectIssuer() {
      const { show } = useToast();
      useEffect(() => {
        show({ message: "effect から", variant: "info" });
      }, [show]);
      return null;
    }
    const view = render(
      <JotaiProvider store={createStore()}>
        <GlobalToast />
        <EffectIssuer />
      </JotaiProvider>,
    );
    await flush();
    expect(texts()).toEqual(["effect から"]);

    view.rerender(
      <JotaiProvider store={createStore()}>
        <GlobalToast />
      </JotaiProvider>,
    );
    await flush(500);

    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });
});
