import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installBrowserContextMenuGuard } from "../../src/shared/ui/menu/browserContextMenu";

let uninstall: () => void;
let reachedApp: ReturnType<typeof vi.fn<(event: Event) => void>>;

beforeEach(() => {
  uninstall = installBrowserContextMenuGuard();
  reachedApp = vi.fn<(event: Event) => void>();
  document.body.addEventListener("contextmenu", reachedApp);
});
afterEach(() => {
  uninstall();
  document.body.removeEventListener("contextmenu", reachedApp);
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

function rightClick(el: Element, init: MouseEventInit = {}) {
  const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, ...init });
  el.dispatchEvent(event);
  return event;
}

describe("installBrowserContextMenuGuard", () => {
  it("入力欄の外ではブラウザのメニューを止め、アプリには届く", () => {
    document.body.innerHTML = "<div id='plain'>text</div><button id='btn'>b</button>";
    for (const id of ["plain", "btn"]) {
      expect(rightClick(document.getElementById(id)!).defaultPrevented).toBe(true);
    }
    expect(reachedApp).toHaveBeenCalledTimes(2);
  });

  it("アプリのメニューが止めたあとも、止められていなければ止める", () => {
    document.body.innerHTML = "<div id='plain'></div>";
    const handled = vi.fn((event: Event) => event.preventDefault());
    document.body.addEventListener("contextmenu", handled);
    expect(rightClick(document.getElementById("plain")!).defaultPrevented).toBe(true);
    document.body.removeEventListener("contextmenu", handled);
  });

  it("入力欄・テキストエリア・編集可能領域の上ではブラウザに任せ、アプリには届けない", () => {
    // jsdom は isContentEditable を持たないので、編集可能な祖先を持つ要素を true にする
    vi.spyOn(HTMLElement.prototype, "isContentEditable", "get").mockImplementation(
      function (this: HTMLElement) {
        return this.closest('[contenteditable="true"]') !== null;
      },
    );
    document.body.innerHTML = `
      <input id="text" type="text">
      <input id="search" type="search">
      <textarea id="area"></textarea>
      <div id="editable" contenteditable="true"><span id="inner">x</span></div>
      <input id="check" type="checkbox">`;
    for (const id of ["text", "search", "area", "editable", "inner"]) {
      reachedApp.mockClear();
      expect(rightClick(document.getElementById(id)!).defaultPrevented).toBe(false);
      expect(reachedApp).not.toHaveBeenCalled();
    }
    expect(rightClick(document.getElementById("check")!).defaultPrevented).toBe(true);
  });

  it("選択中のテキストの上ではブラウザに任せ、その外では止める", () => {
    document.body.innerHTML = "<p id='p'>selected</p>";
    vi.spyOn(window, "getSelection").mockReturnValue({
      isCollapsed: false,
      rangeCount: 1,
      getRangeAt: () => ({
        getClientRects: () => [{ left: 10, right: 50, top: 10, bottom: 30 }],
      }),
    } as unknown as Selection);
    const p = document.getElementById("p")!;
    expect(rightClick(p, { clientX: 20, clientY: 20 }).defaultPrevented).toBe(false);
    expect(rightClick(p, { clientX: 80, clientY: 20 }).defaultPrevented).toBe(true);
  });
});
