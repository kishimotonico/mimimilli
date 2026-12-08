import { useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AnimatePresence } from "motion/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import RootErrorBoundary from "../../src/app/RootErrorBoundary";
import DialogLayer from "../../src/shared/ui/dialog/DialogLayer";
import { closeOpenLayers } from "../../src/shared/ui/layer/closeOpenLayers";
import { hasDialogLayer } from "../../src/shared/ui/layer/layerDom";
import userEvent from "@testing-library/user-event";
import {
  MenuPopup,
  MotionMenuRoot,
  MotionMenuTrigger,
  useMotionMenu,
} from "../../src/shared/ui/menu/MotionMenu";
import { MenuLayerItem } from "../../src/shared/ui/menu/MenuLayerItem";
import { silenceConsoleError } from "../helpers/console";
import { nextTimer, pressBackdrop, pressEscape } from "./dialogTestUtils";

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
  it("入れ子（ポップオーバーの中の日付のカレンダー）の閉じる途中の子が DOM に残っていても、閉じたあとの Esc は誰にも受けられないまま window へ漏れない", async () => {
    const popover = document.createElement("div");
    popover.setAttribute("data-scope", "popover");
    popover.setAttribute("data-part", "content");
    popover.setAttribute("data-state", "open");
    const picker = document.createElement("div");
    picker.setAttribute("data-scope", "date-picker");
    picker.setAttribute("data-part", "content");
    picker.setAttribute("data-state", "open");
    popover.appendChild(picker);
    document.body.appendChild(popover);
    // zag の層の積みの代わり: 開いている一番手前の層を、閉じた印（data-state）にして消費する。閉じる途中の要素は DOM に残り、自分には inert が付かない
    const stack = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      const open = [...document.querySelectorAll('[data-part="content"][data-state="open"]')];
      const top = open[open.length - 1];
      if (!top) return;
      top.setAttribute("data-state", "closed");
      event.preventDefault();
    };
    document.addEventListener("keydown", stack);
    let leaked = 0;
    const count = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) leaked += 1;
    };
    window.addEventListener("keydown", count);

    render(<Toggle />);

    expect(await screen.findByRole("dialog", { name: "親" })).toBeInTheDocument();
    expect(popover).toHaveAttribute("data-state", "closed");
    expect(picker).toHaveAttribute("data-state", "closed");
    expect(picker.isConnected).toBe(true);
    expect(leaked).toBe(0);
    document.removeEventListener("keydown", stack);
    window.removeEventListener("keydown", count);
    popover.remove();
  });

  it("Esc で閉じない層が背後にあると、closeOpenLayers は待ち続けずに投げる", async () => {
    const stubborn = document.createElement("div");
    stubborn.setAttribute("data-scope", "popover");
    stubborn.setAttribute("data-part", "content");
    stubborn.setAttribute("data-state", "open");
    document.body.appendChild(stubborn);
    const escapes = vi.fn();
    stubborn.addEventListener("keydown", escapes);

    await expect(closeOpenLayers()).rejects.toThrow("残り1層");
    expect(escapes).toHaveBeenCalledTimes(3);
    stubborn.remove();
  });

  it("背後の層を閉じきれなかったときは、ダイアログを出さずエラー境界へ届く", async () => {
    silenceConsoleError();
    const stubborn = document.createElement("div");
    stubborn.setAttribute("data-scope", "popover");
    stubborn.setAttribute("data-part", "content");
    stubborn.setAttribute("data-state", "open");
    document.body.appendChild(stubborn);

    render(
      <RootErrorBoundary>
        <Toggle />
      </RootErrorBoundary>,
    );

    try {
      expect(await screen.findByRole("alert")).toHaveTextContent("Esc で閉じない層が残っています");
      expect(screen.queryByRole("dialog", { name: "親" })).toBeNull();
    } finally {
      stubborn.remove();
    }
  });

  it("背後に層（メニュー・ポップオーバー）が開いていると、手前から Esc で全部閉じ終えてから描く。何も開いていなければすぐ描く", async () => {
    const layer = (scope: string) => {
      const element = document.createElement("div");
      element.setAttribute("data-scope", scope);
      element.setAttribute("data-part", "content");
      element.setAttribute("data-state", "open");
      document.body.appendChild(element);
      return element;
    };
    const popover = layer("popover");
    const menu = layer("menu");
    const escaped: string[] = [];
    for (const [name, element] of [
      ["popover", popover],
      ["menu", menu],
    ] as const) {
      element.addEventListener("keydown", (event) => {
        if (event.key !== "Escape") return;
        escaped.push(name);
        element.remove();
      });
    }

    render(<Toggle />);

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(await screen.findByRole("dialog", { name: "親" })).toBeInTheDocument();
    expect(escaped).toEqual(["menu", "popover"]);
  });

  it("AnimatePresence の外に置くと開発時にエラーにする", () => {
    silenceConsoleError();
    expect(() =>
      render(
        <DialogLayer label="親" onClose={() => {}}>
          <span />
        </DialogLayer>,
      ),
    ).toThrow("AnimatePresence");
  });

  it("入れ子の子が自分の AnimatePresence を持たないと開発時にエラーにする", () => {
    silenceConsoleError();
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
    await waitFor(() => expect(document.activeElement).not.toBe(document.body));
    fireEvent.click(screen.getByRole("button", { name: "子を開く" }));
    await pressEscape();
    expect(onCloseChild).toHaveBeenCalledTimes(1);
    expect(onCloseParent).not.toHaveBeenCalled();
  });

  it("閉じると退出中も content が残り（hasDialogLayer）、inert になる", async () => {
    render(<Toggle />);
    expect(hasDialogLayer()).toBe(true);
    await pressEscape();
    const exiting = document.querySelector('[data-scope="dialog"][data-part="content"]');
    expect(exiting).not.toBeNull();
    expect(exiting).toHaveAttribute("inert");
    expect(hasDialogLayer()).toBe(true);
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
    layer.setAttribute("data-state", "open");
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
    await waitFor(() => expect(document.activeElement).not.toBe(document.body));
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

describe("DialogLayer の戻し先", () => {
  function Host({ withFallback }: { withFallback: boolean }) {
    const [open, setOpen] = useState(false);
    const [openerShown, setOpenerShown] = useState(true);
    const [openerDisabled, setOpenerDisabled] = useState(false);
    return (
      <>
        {openerShown && (
          <button type="button" disabled={openerDisabled} onClick={() => setOpen(true)}>
            開く
          </button>
        )}
        <button type="button" id="fallback">
          代わり
        </button>
        <AnimatePresence>
          {open && (
            <DialogLayer
              label="子"
              fallbackFocus={withFallback ? () => document.getElementById("fallback") : undefined}
              onClose={() => setOpen(false)}
            >
              <button type="button" onClick={() => setOpenerShown(false)}>
                元を消す
              </button>
              <button type="button" onClick={() => setOpenerDisabled(true)}>
                元を無効にする
              </button>
            </DialogLayer>
          )}
        </AnimatePresence>
      </>
    );
  }

  it("開いた元が残っていれば、閉じたときそこへ戻る", async () => {
    render(<Host withFallback />);
    const opener = screen.getByRole("button", { name: "開く" });
    opener.focus();
    fireEvent.click(opener);
    await pressEscape();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(opener).toHaveFocus();
  });

  it("開いた元が消えていれば fallbackFocus へ戻り、BODY に落ちない", async () => {
    render(<Host withFallback />);
    const opener = screen.getByRole("button", { name: "開く" });
    opener.focus();
    fireEvent.click(opener);
    const remove = await screen.findByRole("button", { name: "元を消す", hidden: true });
    fireEvent.click(remove);
    await pressEscape();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.getElementById("fallback")).toHaveFocus();
  });

  it("開いた元が無効になっていれば fallbackFocus へ戻り、BODY に落ちない", async () => {
    render(<Host withFallback />);
    const opener = screen.getByRole("button", { name: "開く" });
    opener.focus();
    fireEvent.click(opener);
    const disable = await screen.findByRole("button", { name: "元を無効にする", hidden: true });
    fireEvent.click(disable);
    await pressEscape();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.getElementById("fallback")).toHaveFocus();
  });

  it("初期フォーカスの指定が無効な要素なら、content 自身にフォーカスする", async () => {
    render(
      <AnimatePresence>
        <DialogLayer
          label="親"
          initialFocusEl={() => document.getElementById("off") as HTMLElement}
          onClose={() => {}}
        >
          <input id="off" disabled aria-label="無効" />
          <button type="button">ほか</button>
        </DialogLayer>
      </AnimatePresence>,
    );
    await waitFor(() => expect(document.activeElement?.getAttribute("data-part")).toBe("content"));
  });
});

describe("DialogLayer のフォーカストラップ", () => {
  function TabHost() {
    return (
      <>
        <button type="button">外</button>
        <AnimatePresence>
          <DialogLayer label="親" onClose={() => {}}>
            <button type="button">先頭</button>
            <button type="button" style={{ display: "none" }}>
              非表示
            </button>
            <button type="button" disabled>
              無効
            </button>
            <button type="button">末尾</button>
          </DialogLayer>
        </AnimatePresence>
      </>
    );
  }

  it("末尾から Tab で先頭へ、先頭から Shift+Tab で末尾へ循環し、BODY や外へ出ない", async () => {
    const user = userEvent.setup();
    render(<TabHost />);
    const first = screen.getByRole("button", { name: "先頭", hidden: true });
    const last = screen.getByRole("button", { name: "末尾", hidden: true });
    await waitFor(() => expect(document.activeElement).not.toBe(document.body));
    last.focus();
    await user.tab();
    expect(first).toHaveFocus();
    await user.tab({ shift: true });
    expect(last).toHaveFocus();
  });
});

describe("DialogLayer の backdrop 後のフォーカス", () => {
  it("最後にフォーカスがあったボタンが無効になっていたら、content にフォーカスが残る", async () => {
    function Busy() {
      const [busy, setBusy] = useState(false);
      return (
        <AnimatePresence>
          <DialogLayer label="親" canBackdropClose={() => !busy} onClose={() => {}}>
            <button type="button" disabled={busy} onClick={() => setBusy(true)}>
              登録
            </button>
          </DialogLayer>
        </AnimatePresence>
      );
    }
    render(<Busy />);
    const button = screen.getByRole("button", { name: "登録", hidden: true });
    button.focus();
    fireEvent.focusIn(button);
    fireEvent.click(button);
    await nextTimer();
    await nextTimer();
    const blurLikeBrowser = () => (document.activeElement as HTMLElement | null)?.blur();
    document.addEventListener("pointerdown", blurLikeBrowser, true);
    await pressBackdrop();
    document.removeEventListener("pointerdown", blurLikeBrowser, true);
    expect(document.activeElement?.getAttribute("data-part")).toBe("content");
  });
});
