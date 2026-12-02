import { createElement } from "react";
import { fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useGlobalShortcuts } from "../../src/features/player/model/useGlobalShortcuts";
import { DIALOG_CONTENT_SELECTOR } from "../../src/shared/ui/layer/layerDom";

function TestHost({
  onTogglePlay,
  onSeekRelative,
}: {
  onTogglePlay: () => void;
  onSeekRelative: (deltaSec: number) => void;
}) {
  useGlobalShortcuts({ onTogglePlay, onSeekRelative, isActive: true });
  return createElement(
    "div",
    null,
    createElement("button", { type: "button" }, "button"),
    createElement("a", { href: "#" }, "link"),
    createElement("input", { type: "text" }),
    createElement("button", { type: "button", role: "combobox" }, "select-trigger"),
    createElement("div", { role: "slider", tabIndex: 0 }, "slider"),
    createElement("div", { contentEditable: true }, "editable"),
    createElement(
      "div",
      { role: "menu" },
      createElement("button", { type: "button" }, "menu-item"),
    ),
    createElement(
      "div",
      { role: "listbox" },
      createElement("button", { type: "button", role: "option" }, "option"),
    ),
    createElement("button", { type: "button", "data-player-control": true }, "player-control"),
    createElement("div", { "data-testid": "plain" }, "plain"),
  );
}

afterEach(() => {
  document.querySelectorAll(DIALOG_CONTENT_SELECTOR).forEach((el) => el.remove());
});

describe("useGlobalShortcuts", () => {
  it("フォーカスがボタン・リンク・セレクトのトリガー・contentEditableにあるときはネイティブ動作を優先しショートカットを発火しない", () => {
    const onTogglePlay = vi.fn();
    const onSeekRelative = vi.fn();
    const { getByRole, getByText } = render(
      createElement(TestHost, { onTogglePlay, onSeekRelative }),
    );

    for (const el of [
      getByRole("button", { name: "button" }),
      getByRole("link"),
      getByRole("combobox"),
    ]) {
      fireEvent.keyDown(el, { code: "Space" });
      fireEvent.keyDown(el, { code: "ArrowLeft" });
    }
    fireEvent.keyDown(getByText("editable"), { code: "Space" });

    expect(onTogglePlay).not.toHaveBeenCalled();
    expect(onSeekRelative).not.toHaveBeenCalled();
  });

  it('role="menu"・role="listbox"配下ではネイティブ操作を優先しショートカットを発火しない', () => {
    const onTogglePlay = vi.fn();
    const onSeekRelative = vi.fn();
    const { getByText } = render(createElement(TestHost, { onTogglePlay, onSeekRelative }));

    fireEvent.keyDown(getByText("menu-item"), { code: "Space" });
    fireEvent.keyDown(getByText("option"), { code: "Space" });

    expect(onTogglePlay).not.toHaveBeenCalled();
  });

  it("フォーカスがsliderにあるとき、Spaceはトグル＋preventDefaultされ、矢印はスライダー側に委ねグローバル側は無反応", () => {
    const onTogglePlay = vi.fn();
    const onSeekRelative = vi.fn();
    const { getByRole } = render(createElement(TestHost, { onTogglePlay, onSeekRelative }));
    const slider = getByRole("slider");

    const spaceResult = fireEvent.keyDown(slider, { code: "Space", key: " " });
    expect(onTogglePlay).toHaveBeenCalledTimes(1);
    // fireEventの戻り値はpreventDefaultされなかった(=イベントがdispatchDefault可能なまま)場合にtrueになる。
    // ここではpreventDefaultされる（=スクロールしない）ためfalseが正しい。
    expect(spaceResult).toBe(false);

    fireEvent.keyDown(slider, { code: "ArrowLeft", key: "ArrowLeft" });
    expect(onSeekRelative).not.toHaveBeenCalled();
  });

  it("それ以外の要素にフォーカスがあるときは従来どおりショートカットが効く", () => {
    const onTogglePlay = vi.fn();
    const onSeekRelative = vi.fn();
    const { getByTestId } = render(createElement(TestHost, { onTogglePlay, onSeekRelative }));

    fireEvent.keyDown(getByTestId("plain"), { code: "Space" });
    fireEvent.keyDown(getByTestId("plain"), { code: "ArrowRight" });

    expect(onTogglePlay).toHaveBeenCalledTimes(1);
    expect(onSeekRelative).toHaveBeenCalledWith(10);
  });

  it("data-player-controlを持つボタンにフォーカスがあるとき、Spaceは常にグローバルの再生トグルを発火しpreventDefaultする（ボタン自身のSpace活性化と二重発火しない）", () => {
    const onTogglePlay = vi.fn();
    const onSeekRelative = vi.fn();
    const { getByText } = render(createElement(TestHost, { onTogglePlay, onSeekRelative }));
    const playerControl = getByText("player-control");

    const spaceResult = fireEvent.keyDown(playerControl, { code: "Space" });
    const seenByButton = vi.fn();
    playerControl.addEventListener("keydown", seenByButton);
    fireEvent.keyDown(playerControl, { code: "Space" });
    expect(onTogglePlay).toHaveBeenCalledTimes(2);
    expect(seenByButton).not.toHaveBeenCalled();
    expect(spaceResult).toBe(false);

    // Spaceだけが特別扱いの対象。矢印キーは通常のボタンと同じくネイティブ動作優先のまま。
    fireEvent.keyDown(playerControl, { code: "ArrowLeft" });
    expect(onSeekRelative).not.toHaveBeenCalled();
  });

  it("ダイアログがある間は、どこにフォーカスがあってもショートカットが発火しない", () => {
    const dialog = document.createElement("div");
    dialog.setAttribute("data-scope", "dialog");
    dialog.setAttribute("data-part", "content");
    document.body.appendChild(dialog);

    const onTogglePlay = vi.fn();
    const onSeekRelative = vi.fn();
    const { getByTestId } = render(createElement(TestHost, { onTogglePlay, onSeekRelative }));

    fireEvent.keyDown(getByTestId("plain"), { code: "Space" });
    fireEvent.keyDown(getByTestId("plain"), { code: "ArrowLeft" });

    expect(onTogglePlay).not.toHaveBeenCalled();
    expect(onSeekRelative).not.toHaveBeenCalled();
  });
});

describe("層の中のキー", () => {
  it("メニュー・ポップオーバーの中で押したキーでは再生もシークもしない", () => {
    const onTogglePlay = vi.fn();
    const onSeekRelative = vi.fn();
    const { getByText } = render(
      createElement(
        "div",
        null,
        createElement(TestHost, { onTogglePlay, onSeekRelative }),
        createElement(
          "div",
          { "data-scope": "popover", "data-part": "content" },
          createElement("div", null, "layer-body"),
        ),
      ),
    );
    const body = getByText("layer-body");
    fireEvent.keyDown(body, { code: "Space" });
    fireEvent.keyDown(body, { code: "ArrowLeft" });
    fireEvent.keyDown(body, { code: "ArrowRight" });
    expect(onTogglePlay).not.toHaveBeenCalled();
    expect(onSeekRelative).not.toHaveBeenCalled();
    fireEvent.keyDown(getByText("plain"), { code: "Space" });
    expect(onTogglePlay).toHaveBeenCalledTimes(1);
  });
});
