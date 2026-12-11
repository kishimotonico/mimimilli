import { createElement } from "react";
import { createPortal } from "react-dom";
import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { popupConstraints, usePopupDrag } from "../../src/features/player/model/usePopupDrag";

const { start, animate } = vi.hoisted(() => ({ start: vi.fn(), animate: vi.fn() }));

vi.mock("motion/react", async () => {
  const actual = await vi.importActual<typeof import("motion/react")>("motion/react");
  return {
    ...actual,
    useDragControls: () => ({ start }),
    animate,
  };
});

function Host() {
  const drag = usePopupDrag();
  return createElement(
    "div",
    {
      ref: drag.popupRef,
      onPointerDown: drag.onPointerDown,
      onDoubleClick: drag.onDoubleClick,
      "data-testid": "popup",
    },
    createPortal(createElement("div", { role: "menuitemradio" }, "1.0×"), document.body),
    createElement("button", { type: "button" }, "中のボタン"),
    createElement("div", { "data-scope": "slider", "data-testid": "slider" }),
  );
}

describe("usePopupDrag", () => {
  it("ポップアップ内の余白からはドラッグを始め、ボタンからは始めない", () => {
    start.mockClear();
    const { getByText } = render(createElement(Host));
    const surface = getByText("中のボタン").parentElement!;
    fireEvent.pointerDown(surface, { button: 0 });
    expect(start).toHaveBeenCalledTimes(1);
    fireEvent.pointerDown(getByText("中のボタン"), { button: 0 });
    expect(start).toHaveBeenCalledTimes(1);
  });

  it("ポータルした層の中の pointerdown・ダブルクリックでは、ドラッグも位置のリセットも起きない", () => {
    start.mockClear();
    const { getByTestId } = render(createElement(Host));
    const item = document.body.querySelector("[role='menuitemradio']")!;
    animate.mockClear();
    fireEvent.pointerDown(item, { button: 0 });
    expect(start).not.toHaveBeenCalled();
    fireEvent.doubleClick(item);
    expect(animate).not.toHaveBeenCalled();
    fireEvent.doubleClick(getByTestId("popup"));
    expect(animate).toHaveBeenCalled();
  });

  it("右を空けるときは、範囲の右端をその幅の左へ寄せ、狭い画面では左端で止める", () => {
    const layout = {
      viewportWidth: 1280,
      viewportHeight: 800,
      rightPx: 16,
      bottomPx: 24,
      width: 336,
      height: 560,
    };
    expect(popupConstraints(layout, 0)).toEqual({ left: -928, top: -216, right: 16, bottom: 24 });
    expect(popupConstraints(layout, 340).right).toBe(-340);
    const narrow = popupConstraints({ ...layout, viewportWidth: 600 }, 340);
    expect(narrow.right).toBe(-248);
    expect(narrow.left).toBe(narrow.right);
  });

  it("スライダーの中の pointerdown・ダブルクリックでは、ドラッグも位置のリセットも起きない", () => {
    start.mockClear();
    animate.mockClear();
    const { getByTestId } = render(createElement(Host));
    fireEvent.pointerDown(getByTestId("slider"), { button: 0 });
    fireEvent.doubleClick(getByTestId("slider"));
    expect(start).not.toHaveBeenCalled();
    expect(animate).not.toHaveBeenCalled();
  });
});
