import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { TagAddPopover } from "../../src/features/library/ui/preview/TagAddPopover";

describe("TagAddPopover", () => {
  it("候補のクリックで確定する", async () => {
    const onSelect = vi.fn();
    render(
      <TagAddPopover
        suggestions={["ASMR", "睡眠用"]}
        excludeTags={[]}
        onSelect={onSelect}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "タグを追加" }));
    await userEvent.type(screen.getByRole("combobox"), "睡");

    const option = screen.getByRole("option", { name: /睡眠用/ });
    await userEvent.click(option);

    expect(onSelect).toHaveBeenCalledWith("睡眠用");
  });
});
