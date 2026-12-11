import { afterEach, describe, expect, it } from "vitest";
import { acceptsQueueShortcut } from "../../src/features/player/model/useQueueShortcut";

function keyOn(html: string, init: KeyboardEventInit = {}) {
  document.body.innerHTML = html;
  const target = document.querySelector("[data-target]") ?? document.body;
  const event = new KeyboardEvent("keydown", { key: "q", bubbles: true, ...init });
  Object.defineProperty(event, "target", { value: target });
  return acceptsQueueShortcut(event);
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("Q でキューを開閉する条件", () => {
  it("本文やボタンの上では受ける", () => {
    expect(keyOn("")).toBe(true);
    expect(keyOn("<button data-target>入口</button>")).toBe(true);
  });

  it("入力欄・リスト・メニュー・層の中では受けない", () => {
    expect(keyOn("<input data-target />")).toBe(false);
    expect(keyOn('<div contenteditable="true" data-target></div>')).toBe(false);
    expect(keyOn('<div role="listbox"><div role="option" data-target></div></div>')).toBe(false);
    expect(keyOn('<div role="menu"><div data-target></div></div>')).toBe(false);
    expect(
      keyOn('<div data-scope="popover" data-part="content"><button data-target></button></div>'),
    ).toBe(false);
  });

  it("IME の変換中・キーリピート・修飾キー付き・ダイアログがある間は受けない", () => {
    expect(keyOn("", { isComposing: true })).toBe(false);
    expect(keyOn("", { repeat: true })).toBe(false);
    expect(keyOn("", { ctrlKey: true })).toBe(false);
    expect(keyOn('<div data-scope="dialog" data-part="content"></div>')).toBe(false);
  });
});
