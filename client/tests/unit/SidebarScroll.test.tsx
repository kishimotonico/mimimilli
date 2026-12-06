import { createRef } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import SidebarScroll from "../../src/shared/ui/sidebar/SidebarScroll";

afterEach(cleanup);

describe("SidebarScroll", () => {
  it("右クリックメニューやドラッグの自動スクロールが渡す ref とイベントハンドラーを、そのまま要素へ渡す", () => {
    const ref = createRef<HTMLDivElement>();
    const onContextMenu = vi.fn();
    render(
      <SidebarScroll ref={ref} onContextMenu={onContextMenu} className="extra" data-testid="scroll">
        中身
      </SidebarScroll>,
    );

    const element = screen.getByTestId("scroll");
    expect(ref.current).toBe(element);
    expect(element).toHaveClass("mll-sidebar__scroll", "extra");
    fireEvent.contextMenu(element);
    expect(onContextMenu).toHaveBeenCalledTimes(1);
  });
});
