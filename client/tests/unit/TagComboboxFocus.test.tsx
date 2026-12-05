// TagComboboxのfocusOnMountは、mountごとに入力欄へのフォーカスと枠内への移動を1回だけ行う。
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import TagCombobox from "../../src/shared/ui/TagCombobox";

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

function ui(disabled: boolean) {
  return (
    <TagCombobox
      focusOnMount
      disabled={disabled}
      suggestions={[]}
      onSelect={vi.fn()}
      onCancel={vi.fn()}
    />
  );
}

function callsOn(spy: { mock: { contexts: unknown[] } }, element: Element) {
  return spy.mock.contexts.filter((context) => context === element).length;
}

describe("TagCombobox focusOnMount", () => {
  afterEach(() => vi.restoreAllMocks());

  it("disabled を切り替えても、入力欄へのフォーカスと枠内への移動は1回のまま", async () => {
    const focus = vi.spyOn(HTMLElement.prototype, "focus");
    const scrollIntoView = vi.spyOn(Element.prototype, "scrollIntoView");
    const { rerender } = render(ui(false));
    const input = screen.getByRole("combobox");
    await nextFrame();
    expect(callsOn(focus, input)).toBe(1);
    expect(callsOn(scrollIntoView, input)).toBe(1);

    rerender(ui(true));
    rerender(ui(false));
    await nextFrame();
    expect(callsOn(focus, input)).toBe(1);
    expect(callsOn(scrollIntoView, input)).toBe(1);
  });

  it("disabled で mount したときは、最初に有効になったときに1回だけ行う", async () => {
    const focus = vi.spyOn(HTMLElement.prototype, "focus");
    const scrollIntoView = vi.spyOn(Element.prototype, "scrollIntoView");
    const { rerender } = render(ui(true));
    const input = screen.getByRole("combobox");
    await nextFrame();
    expect(callsOn(focus, input)).toBe(0);
    expect(callsOn(scrollIntoView, input)).toBe(0);

    rerender(ui(false));
    await nextFrame();
    rerender(ui(true));
    rerender(ui(false));
    await nextFrame();
    expect(callsOn(focus, input)).toBe(1);
    expect(callsOn(scrollIntoView, input)).toBe(1);
  });
});
