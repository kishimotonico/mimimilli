import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Menu } from "@ark-ui/react/menu";
import { describe, expect, it, vi } from "vitest";
import { settle } from "../helpers/settle";
import {
  MenuPopup,
  MotionContextMenu,
  MotionMenuRoot,
  MotionMenuTrigger,
  useMotionMenu,
} from "../../src/shared/ui/menu/MotionMenu";

function InnerButtonMenu() {
  const menu = useMotionMenu();
  return (
    <MotionMenuRoot handle={menu}>
      <MotionMenuTrigger>
        <button type="button">内側</button>
      </MotionMenuTrigger>
      <MenuPopup aria-label="内側のメニュー">
        <Menu.Item value="b" valueText="内側の項目">
          内側の項目
        </Menu.Item>
      </MenuPopup>
    </MotionMenuRoot>
  );
}

function TestMenu({ resolve }: { resolve: (target: Element) => boolean }) {
  const menu = useMotionMenu();
  return (
    <MotionContextMenu
      handle={menu}
      resolveTarget={(event) => event.target instanceof Element && resolve(event.target)}
      returnFocusTo={() => document.querySelector<HTMLElement>("[data-testid=row]")}
      menu={
        <MenuPopup aria-label="テスト">
          <Menu.Item value="a" valueText="項目">
            項目
          </Menu.Item>
        </MenuPopup>
      }
    >
      <div data-testid="area">
        <button type="button" data-testid="row">
          行
        </button>
        <span data-testid="outside">外</span>
        <InnerButtonMenu />
      </div>
    </MotionContextMenu>
  );
}

const rowOnly = (target: Element) => target.getAttribute("data-testid") === "row";

describe("MotionContextMenu", () => {
  it("対象を確定できたときだけ開き、確定できない場所の右クリックでは開いているメニューを閉じる", async () => {
    render(<TestMenu resolve={rowOnly} />);

    fireEvent.contextMenu(screen.getByTestId("row"), { clientX: 10, clientY: 10 });
    await screen.findByRole("menu");

    const notPrevented = fireEvent.contextMenu(screen.getByTestId("outside"), {
      clientX: 20,
      clientY: 20,
    });
    expect(notPrevented).toBe(false);
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  });

  it("メニューキー（座標の無い contextmenu）では対象を確定してから開き、Esc で戻し先へフォーカスを戻す", async () => {
    const user = userEvent.setup();
    const resolve = vi.fn(rowOnly);
    render(<TestMenu resolve={resolve} />);
    const row = screen.getByTestId("row");
    row.focus();

    fireEvent.contextMenu(row);
    expect(resolve).toHaveBeenCalledTimes(1);
    await screen.findByRole("menu");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    expect(row).toHaveFocus();
  });

  it("タッチの長押しでは zag の長押しタイマーで開かない（対象を確定する contextmenu だけが開く）", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      render(<TestMenu resolve={rowOnly} />);
      fireEvent.pointerDown(screen.getByTestId("row"), {
        pointerType: "touch",
        clientX: 10,
        clientY: 10,
      });
      await vi.advanceTimersByTimeAsync(2000);
      expect(screen.queryByRole("menu")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("確定できない場所では閉じたまま開かない", async () => {
    const resolve = vi.fn(() => false);
    render(<TestMenu resolve={resolve} />);
    fireEvent.contextMenu(screen.getByTestId("row"), { clientX: 10, clientY: 10 });
    // 対象の判定が呼ばれたあとで、メニューが開かないことを見る
    await waitFor(() => expect(resolve).toHaveBeenCalled());
    await settle();
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("中に置いたボタン起点のメニューは、サブメニューにならず Esc で閉じる", async () => {
    const user = userEvent.setup();
    render(<TestMenu resolve={rowOnly} />);
    await user.click(screen.getByRole("button", { name: "内側" }));
    await screen.findByRole("menu");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    expect(screen.getByRole("button", { name: "内側" })).toHaveFocus();
  });
});
