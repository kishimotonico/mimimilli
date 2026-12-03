// TagComboboxのEscape: リスト開は閉じるだけ、リスト閉はonCancel。IME変換中のキーは何も動かさない。
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import TagCombobox from "../../src/shared/ui/TagCombobox";

function setup(overrides: { onSelect?: (tag: string) => void; onCancel?: () => void } = {}) {
  const onSelect = overrides.onSelect ?? vi.fn();
  const onCancel = overrides.onCancel ?? vi.fn();
  render(<TagCombobox suggestions={["ASMR", "睡眠用"]} onSelect={onSelect} onCancel={onCancel} />);
  return { onSelect, onCancel, input: screen.getByRole("combobox") };
}

describe("TagCombobox Escape", () => {
  it("リスト開のEscapeはリストだけを閉じ、入力を残し、onCancelを呼ばない", async () => {
    const { input, onCancel } = setup();
    await userEvent.type(input, "ASMR");
    expect(screen.queryByRole("listbox")).not.toBeNull();

    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    expect(input).toHaveValue("ASMR");
    expect(input).toHaveFocus();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("リスト閉のEscapeはonCancelを呼び、既定動作を止める", () => {
    const { input, onCancel } = setup();
    input.focus();

    expect(fireEvent.keyDown(input, { key: "Escape" })).toBe(false);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("IME変換中のキーは、リストもonCancelも上の層も動かさず、既定動作は止めない", async () => {
    const { input, onCancel } = setup();
    await userEvent.type(input, "ASMR");
    const reachedWindow = vi.fn();
    window.addEventListener("keydown", reachedWindow);

    const composing = fireEvent.keyDown(input, { key: "Escape", isComposing: true });
    const keyCode229 = fireEvent.keyDown(input, { key: "Escape", keyCode: 229 });
    const process = fireEvent.keyDown(input, { key: "Process", keyCode: 229 });
    window.removeEventListener("keydown", reachedWindow);

    expect([composing, keyCode229, process]).toEqual([true, true, true]);
    expect(reachedWindow).not.toHaveBeenCalled();
    expect(screen.queryByRole("listbox")).not.toBeNull();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("リスト閉でもIME変換中のキーはonCancelも上の層も動かさず、既定動作は止めない", () => {
    const { input, onCancel } = setup();
    input.focus();
    const reachedWindow = vi.fn();
    window.addEventListener("keydown", reachedWindow);

    const results = [
      fireEvent.keyDown(input, { key: "Escape", keyCode: 229 }),
      fireEvent.keyDown(input, { key: "Process", keyCode: 229 }),
    ];
    window.removeEventListener("keydown", reachedWindow);

    expect(results).toEqual([true, true]);
    expect(reachedWindow).not.toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("IME変換確定のEnterはタグを確定しない", async () => {
    const { input, onSelect } = setup();
    await userEvent.type(input, "睡");

    fireEvent.keyDown(input, { key: "Enter", isComposing: true });
    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.queryByRole("listbox")).not.toBeNull();
    expect(input).toHaveValue("睡");

    await userEvent.keyboard("{Enter}");
    expect(onSelect).toHaveBeenCalledWith("睡眠用");
    await waitFor(() => expect(input).toHaveValue(""));
  });
});
