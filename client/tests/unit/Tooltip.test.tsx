import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Menu } from "@ark-ui/react/menu";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SHORTCUTS } from "../../src/shared/lib/shortcuts";
import IconButton from "../../src/shared/ui/IconButton";
import { I } from "../../src/shared/ui/Icon";
import {
  MenuPopup,
  MotionMenuRoot,
  MotionMenuTrigger,
  useMotionMenu,
} from "../../src/shared/ui/menu/MotionMenu";
import TooltipHost from "../../src/shared/ui/tooltip/TooltipHost";
import WithTooltip from "../../src/shared/ui/tooltip/WithTooltip";

const flush = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
const tip = () => screen.queryByRole("tooltip");

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  vi.useRealTimers();
});

function renderHost(ui: React.ReactNode) {
  return render(<TooltipHost>{ui}</TooltipHost>);
}

function MenuTrigger() {
  const menu = useMotionMenu();
  return (
    <MotionMenuRoot handle={menu}>
      <MotionMenuTrigger>
        <IconButton icon={I.sort} label="並び順" tooltip="並び順: 追加日" />
      </MotionMenuTrigger>
    </MotionMenuRoot>
  );
}

function RawMenuTrigger() {
  const menu = useMotionMenu();
  return (
    <MotionMenuRoot handle={menu}>
      <MotionMenuTrigger>
        <WithTooltip content="生の層トリガー">
          <button>raw</button>
        </WithTooltip>
      </MotionMenuTrigger>
      <MenuPopup aria-label="メニュー">
        <Menu.Item value="a">項目</Menu.Item>
      </MenuPopup>
    </MotionMenuRoot>
  );
}

describe("ツールチップ", () => {
  it("Tab で開き文言とキー表示が出る。ホバーは400msで開く", async () => {
    renderHost(
      <>
        <WithTooltip content="再生" shortcut={SHORTCUTS.togglePlay}>
          <button>a</button>
        </WithTooltip>
        <WithTooltip content="次へ">
          <button>b</button>
        </WithTooltip>
      </>,
    );
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.tab();
    expect(tip()).toHaveTextContent("再生");
    expect(tip()?.querySelector("kbd")).toHaveTextContent("Space");

    await user.hover(screen.getByText("b"));
    await flush(0);
    expect(tip()).toHaveTextContent("次へ");

    await user.unhover(screen.getByText("b"));
    await flush(300);
    expect(tip()).toBeNull();
    await user.hover(screen.getByText("a"));
    await flush(300);
    expect(tip()).toBeNull();
    await flush(150);
    expect(tip()).toHaveTextContent("再生");
  });

  it("Tab 以外のフォーカスでは開かず、開いている別のツールチップは閉じる", async () => {
    renderHost(
      <>
        <WithTooltip content="A">
          <button>a</button>
        </WithTooltip>
        <WithTooltip content="B">
          <button>b</button>
        </WithTooltip>
      </>,
    );
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    act(() => screen.getByText("b").focus());
    expect(tip()).toBeNull();
    await user.tab({ shift: true });
    expect(tip()).toHaveTextContent("A");
    act(() => screen.getByText("b").focus());
    await flush(200);
    expect(tip()).toBeNull();
  });

  it("メニューのトリガーの内側でも見える形で出て、開いている間はホバーで出ない", async () => {
    renderHost(<MenuTrigger />);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const trigger = screen.getByRole("button", { name: "並び順" });
    await user.hover(trigger);
    await flush(500);
    expect(tip()).toBeVisible();
    expect(tip()).toHaveTextContent("並び順: 追加日");
    await user.click(trigger);
    await flush(200);
    expect(tip()).toBeNull();
    await user.unhover(trigger);
    await user.hover(trigger);
    await flush(600);
    expect(tip()).toBeNull();
  });

  it("MotionMenuTrigger > WithTooltip > button でも層が開き、id と data-scope は menu のものが残る", async () => {
    for (const withHost of [true, false]) {
      const { unmount } = render(
        withHost ? (
          <TooltipHost>
            <RawMenuTrigger />
          </TooltipHost>
        ) : (
          <RawMenuTrigger />
        ),
      );
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      const trigger = screen.getByRole("button", { name: "raw" });
      expect(trigger.id).toMatch(/^menu:/);
      expect(trigger).toHaveAttribute("data-scope", "menu");
      await user.click(trigger);
      expect(await screen.findByRole("menu")).toBeInTheDocument();
      expect(trigger).toHaveAttribute("aria-expanded", "true");
      unmount();
    }
  });

  it("aria-expanded が true のトリガーはホバーで開かない", async () => {
    renderHost(
      <WithTooltip content="層">
        <button aria-expanded="true">a</button>
      </WithTooltip>,
    );
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.hover(screen.getByText("a"));
    await flush(600);
    expect(tip()).toBeNull();
  });

  it("表示中の Esc を消費せず、ツールチップは閉じる", async () => {
    const onInputKey = vi.fn();
    const windowKeys: { key: string; defaultPrevented: boolean }[] = [];
    const onWindowKey = (e: KeyboardEvent) =>
      windowKeys.push({ key: e.key, defaultPrevented: e.defaultPrevented });
    window.addEventListener("keydown", onWindowKey);
    renderHost(
      <>
        <WithTooltip content="A">
          <button>a</button>
        </WithTooltip>
        <input aria-label="入力" onKeyDown={(e) => onInputKey(e.key)} />
      </>,
    );
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.tab();
    expect(tip()).not.toBeNull();
    fireEvent.keyDown(screen.getByLabelText("入力"), { key: "Escape" });
    await flush(200);
    expect(tip()).toBeNull();
    expect(onInputKey).toHaveBeenCalledWith("Escape");
    expect(windowKeys).toContainEqual({ key: "Escape", defaultPrevented: false });
    window.removeEventListener("keydown", onWindowKey);
  });

  it("表示中のトリガーが外れたら閉じ、次のトリガーは遅延を待って開く", async () => {
    function Harness() {
      const [shown, setShown] = useState(true);
      return (
        <>
          {shown && (
            <WithTooltip content="A">
              <button onClick={() => setShown(false)}>a</button>
            </WithTooltip>
          )}
          <WithTooltip content="B">
            <button>b</button>
          </WithTooltip>
          <button onClick={() => setShown(false)}>remove</button>
        </>
      );
    }
    renderHost(<Harness />);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.tab();
    expect(tip()).toHaveTextContent("A");
    fireEvent.click(screen.getByText("remove"));
    await flush(200);
    expect(tip()).toBeNull();
    await user.hover(screen.getByText("b"));
    await flush(100);
    expect(tip()).toBeNull();
    await flush(400);
    expect(tip()).toHaveTextContent("B");
  });

  it("ホバーで開いたトリガーを押して外したあとも、別のトリガーのホバーが遅延後に開く", async () => {
    function Harness() {
      const [shown, setShown] = useState(true);
      return (
        <>
          {shown && (
            <WithTooltip content="A">
              <button onClick={() => setShown(false)}>a</button>
            </WithTooltip>
          )}
          <WithTooltip content="B">
            <button>b</button>
          </WithTooltip>
        </>
      );
    }
    renderHost(<Harness />);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.hover(screen.getByText("a"));
    await flush(500);
    expect(tip()).toHaveTextContent("A");
    await user.click(screen.getByText("a"));
    await flush(300);
    expect(tip()).toBeNull();
    await user.hover(screen.getByText("b"));
    await flush(500);
    expect(tip()).toHaveTextContent("B");
  });

  it("ホストの外では子だけを描き、IconButton は disabledReason と tooltip={null} に従う", async () => {
    const { unmount } = render(
      <WithTooltip content="x">
        <button>plain</button>
      </WithTooltip>,
    );
    expect(screen.getByText("plain")).toBeInTheDocument();
    unmount();

    renderHost(
      <>
        <IconButton icon={I.x} label="削除" disabled disabledReason="保護を外すと削除できます" />
        <IconButton icon={I.x} label="閉じる" tooltip={null} />
      </>,
    );
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.hover(screen.getByRole("button", { name: "削除" }));
    await flush(500);
    expect(tip()).toHaveTextContent("保護を外すと削除できます");
    await user.unhover(screen.getByRole("button", { name: "削除" }));
    await flush(300);
    await user.hover(screen.getByRole("button", { name: "閉じる" }));
    await flush(500);
    expect(tip()).toBeNull();
  });
});
