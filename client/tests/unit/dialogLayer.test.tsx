import { useState } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AnimatePresence } from "motion/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import DialogLayer from "../../src/shared/ui/dialog/DialogLayer";
import { hasDialogLayer } from "../../src/shared/ui/layer/layerDom";
import userEvent from "@testing-library/user-event";
import {
  MenuPopup,
  MotionMenuRoot,
  MotionMenuTrigger,
  useMotionMenu,
} from "../../src/shared/ui/menu/MotionMenu";
import { MenuLayerItem } from "../../src/shared/ui/menu/MenuLayerItem";
import { pressBackdrop, pressEscape } from "./dialogTestUtils";

afterEach(() => vi.restoreAllMocks());

function Toggle({
  onClose = () => {},
  canBackdropClose,
}: {
  onClose?: () => void;
  canBackdropClose?: () => boolean;
}) {
  const [open, setOpen] = useState(true);
  return (
    <AnimatePresence>
      {open && (
        <DialogLayer
          label="親"
          canBackdropClose={canBackdropClose}
          onClose={() => {
            onClose();
            setOpen(false);
          }}
        >
          <button type="button">中身</button>
        </DialogLayer>
      )}
    </AnimatePresence>
  );
}

describe("DialogLayer", () => {
  it("AnimatePresence の外に置くと開発時にエラーにする", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() =>
      render(
        <DialogLayer label="親" onClose={() => {}}>
          <span />
        </DialogLayer>,
      ),
    ).toThrow("AnimatePresence");
  });

  it("入れ子の子が自分の AnimatePresence を持たないと開発時にエラーにする", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() =>
      render(
        <AnimatePresence>
          <DialogLayer label="親" onClose={() => {}}>
            <DialogLayer label="子" onClose={() => {}}>
              <span />
            </DialogLayer>
          </DialogLayer>
        </AnimatePresence>,
      ),
    ).toThrow("AnimatePresence");
  });

  it("入れ子の子は自分の AnimatePresence で描ける。Esc は最前面だけ閉じる", async () => {
    const onCloseChild = vi.fn();
    const onCloseParent = vi.fn();
    function Nested() {
      const [child, setChild] = useState(false);
      return (
        <AnimatePresence>
          <DialogLayer label="親" onClose={onCloseParent}>
            <button type="button" onClick={() => setChild(true)}>
              子を開く
            </button>
            <AnimatePresence>
              {child && (
                <DialogLayer label="子" role="alertdialog" onClose={onCloseChild}>
                  <span />
                </DialogLayer>
              )}
            </AnimatePresence>
          </DialogLayer>
        </AnimatePresence>
      );
    }
    render(<Nested />);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 40));
    });
    fireEvent.click(screen.getByRole("button", { name: "子を開く" }));
    await pressEscape();
    expect(onCloseChild).toHaveBeenCalledTimes(1);
    expect(onCloseParent).not.toHaveBeenCalled();
  });

  it("閉じると退出中も content が残り（hasDialogLayer）、inert になる", async () => {
    render(<Toggle />);
    expect(hasDialogLayer()).toBe(true);
    await pressEscape();
    await waitFor(() => expect(hasDialogLayer()).toBe(false));
  });

  it("backdrop は canBackdropClose が false のとき閉じない", async () => {
    const onClose = vi.fn();
    render(<Toggle onClose={onClose} canBackdropClose={() => false} />);
    await pressBackdrop();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("層を開いたままの backdrop では閉じない", async () => {
    const onClose = vi.fn();
    render(<Toggle onClose={onClose} />);
    const layer = document.createElement("div");
    layer.setAttribute("data-scope", "menu");
    layer.setAttribute("data-part", "content");
    document.body.appendChild(layer);
    await pressBackdrop();
    expect(onClose).not.toHaveBeenCalled();
    layer.remove();
    await pressBackdrop();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("変換中の Esc では閉じない", async () => {
    const onClose = vi.fn();
    render(<Toggle onClose={onClose} />);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 40));
    });
    fireEvent.keyDown(screen.getByRole("button", { name: "中身" }), {
      key: "Process",
      keyCode: 229,
    });
    fireEvent.keyDown(screen.getByRole("button", { name: "中身" }), {
      key: "Escape",
      keyCode: 229,
    });
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("DialogLayer のフォーカスの戻し先", () => {
  it("メニューの項目から開いたダイアログを閉じると、メニューのトリガーへ戻る", async () => {
    function Host() {
      const [open, setOpen] = useState(false);
      const handle = useMotionMenu();
      return (
        <>
          <MotionMenuRoot handle={handle}>
            <MotionMenuTrigger>
              <button type="button">メニュー</button>
            </MotionMenuTrigger>
            <MenuPopup>
              <MenuLayerItem value="open" onSelect={() => setOpen(true)}>
                開く
              </MenuLayerItem>
            </MenuPopup>
          </MotionMenuRoot>
          <AnimatePresence>
            {open && (
              <DialogLayer label="子" onClose={() => setOpen(false)}>
                <button type="button">中身</button>
              </DialogLayer>
            )}
          </AnimatePresence>
        </>
      );
    }
    const user = userEvent.setup();
    render(<Host />);
    const trigger = screen.getByRole("button", { name: "メニュー" });
    await user.click(trigger);
    await user.click(await screen.findByRole("menuitem", { name: "開く" }));
    await screen.findByRole("dialog", { name: "子" });
    await pressEscape();
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "子" })).toBeNull());
    expect(trigger).toHaveFocus();
  });
});
