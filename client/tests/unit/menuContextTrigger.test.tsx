import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Menu } from "@ark-ui/react/menu";
import { describe, expect, it } from "vitest";
import {
  MenuPopup,
  MotionMenuContextTrigger,
  MotionMenuRoot,
  useMotionMenu,
} from "../../src/shared/ui/menu/MotionMenu";

function TestMenu({ resolve }: { resolve: (target: Element) => boolean }) {
  const menu = useMotionMenu();
  return (
    <MotionMenuRoot handle={menu}>
      <MotionMenuContextTrigger
        resolveTarget={(event) => event.target instanceof Element && resolve(event.target)}
      >
        <div data-testid="area">
          <button type="button" data-testid="row">
            行
          </button>
          <span data-testid="outside">外</span>
        </div>
      </MotionMenuContextTrigger>
      <MenuPopup aria-label="テスト">
        <Menu.Item value="a" valueText="項目">
          項目
        </Menu.Item>
      </MenuPopup>
    </MotionMenuRoot>
  );
}

describe("MotionMenuContextTrigger", () => {
  it("対象を確定できたときだけ開き、確定できない場所の右クリックでは開いているメニューを閉じる", async () => {
    render(<TestMenu resolve={(target) => target.getAttribute("data-testid") === "row"} />);

    fireEvent.contextMenu(screen.getByTestId("row"), { clientX: 10, clientY: 10 });
    await screen.findByRole("menu");

    const notPrevented = fireEvent.contextMenu(screen.getByTestId("outside"), {
      clientX: 20,
      clientY: 20,
    });
    expect(notPrevented).toBe(false);
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  });

  it("確定できない場所では閉じたまま開かない", async () => {
    render(<TestMenu resolve={() => false} />);
    fireEvent.contextMenu(screen.getByTestId("row"), { clientX: 10, clientY: 10 });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByRole("menu")).toBeNull();
  });
});
