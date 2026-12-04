import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import TagCombobox from "../../src/shared/ui/TagCombobox";

const annotate = (tag: string) => {
  if (tag === "ASMR") return { note: "8件に付与済み" };
  if (tag === "ASMR/全部") return { note: "全件に付与済み", disabled: true };
  return null;
};

function setup() {
  const onSelect = vi.fn();
  render(
    <TagCombobox
      suggestions={["ASMR", "ASMR/全部", "ASMR/新規"]}
      annotate={annotate}
      onSelect={onSelect}
      onCancel={vi.fn()}
    />,
  );
  return { onSelect, input: screen.getByRole("combobox") };
}

describe("TagCombobox の候補の注記", () => {
  it("候補の右に注記を出し、全件に付いている候補は無効で選べない", async () => {
    const { onSelect, input } = setup();
    await userEvent.type(input, "ASMR");

    const partial = await screen.findByRole("option", { name: /^ASMR\s*8件に付与済み/ });
    expect(partial).toHaveTextContent("8件に付与済み");
    expect(partial).not.toHaveAttribute("data-disabled");

    const all = screen.getByRole("option", { name: /ASMR\/全部/ });
    expect(all).toHaveTextContent("全件に付与済み");
    expect(all).toHaveAttribute("data-disabled");
    await userEvent.click(all);
    expect(onSelect).not.toHaveBeenCalled();

    await userEvent.click(partial);
    await waitFor(() => expect(onSelect).toHaveBeenCalledWith("ASMR"));
  });

  it("注記のない候補には何も足さない", async () => {
    const { input } = setup();
    await userEvent.type(input, "新規");
    const option = await screen.findByRole("option", { name: /ASMR\/新規/ });
    expect(option).toHaveTextContent(/^ASMR\/新規$/);
  });
});
