// TagComboboxのリストは、外側クリック・スクロール・フォーカス移動で閉じ、リスト内の操作では閉じない。
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import TagCombobox from "../../src/shared/ui/TagCombobox";

async function openList() {
  render(
    <div data-testid="scroller">
      <TagCombobox suggestions={["ASMR"]} onSelect={vi.fn()} onCancel={vi.fn()} />
      <button type="button">外側</button>
      <p data-testid="plain">フォーカスできない外側</p>
    </div>,
  );
  const input = screen.getByRole("combobox");
  await userEvent.type(input, "ASMR");
  expect(screen.queryByRole("listbox")).not.toBeNull();
  return input;
}

const closed = () => vi.waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());

describe("TagCombobox リストの閉じ方", () => {
  it("外側クリックで閉じ、一致しない入力は残る", async () => {
    const input = await openList();
    await userEvent.clear(input);
    await userEvent.type(input, "ASM");
    await userEvent.click(screen.getByTestId("plain"));
    await closed();
    expect(input).toHaveValue("ASM");
  });

  it("リスト内のpointerdownでは閉じない", async () => {
    await openList();
    fireEvent.pointerDown(screen.getByRole("option", { name: /ASMR/ }));
    expect(screen.queryByRole("listbox")).not.toBeNull();
  });

  it("フォーカスが外へ移ると閉じる", async () => {
    await openList();
    screen.getByRole("button", { name: "外側" }).focus();
    await closed();
  });

  it("入力欄の祖先のスクロールで閉じる", async () => {
    await openList();
    fireEvent.scroll(screen.getByTestId("scroller"));
    await closed();
  });

  it("入力を残して外へ移ったあと、入力欄へフォーカスが戻ると候補を出し直す。入力が空なら開かない", async () => {
    const input = await openList();
    screen.getByRole("button", { name: "外側" }).focus();
    await closed();
    expect(input).toHaveValue("ASMR");

    input.focus();
    await vi.waitFor(() => expect(screen.queryByRole("listbox")).not.toBeNull());
  });

  it("relatedTarget の無いフォーカス（BODY からの復帰）では候補を開かず、別の要素からのフォーカスでは開く", async () => {
    const input = await openList();
    await userEvent.click(screen.getByTestId("plain"));
    await closed();
    expect(input).toHaveValue("ASMR");

    fireEvent.focus(input);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.queryByRole("listbox")).toBeNull();

    fireEvent.focus(input, { relatedTarget: screen.getByRole("button", { name: "外側" }) });
    await vi.waitFor(() => expect(screen.queryByRole("listbox")).not.toBeNull());
  });

  it("入力を残して戻って候補を出し直したあと、Enter で先頭の候補を確定する", async () => {
    const onSelect = vi.fn();
    render(
      <div>
        <TagCombobox suggestions={["ASMR", "ASMR2"]} onSelect={onSelect} onCancel={vi.fn()} />
        <button type="button">外側</button>
      </div>,
    );
    const input = screen.getByRole("combobox");
    await userEvent.type(input, "ASM");
    screen.getByRole("button", { name: "外側" }).focus();
    await closed();

    input.focus();
    await vi.waitFor(() => expect(screen.queryByRole("listbox")).not.toBeNull());
    await userEvent.keyboard("{Enter}");
    expect(onSelect).toHaveBeenCalledWith("ASMR");
  });

  it("入力が空のままフォーカスしても候補は開かない", async () => {
    render(<TagCombobox suggestions={["ASMR"]} onSelect={vi.fn()} onCancel={vi.fn()} />);
    screen.getByRole("combobox").focus();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.queryByRole("listbox")).toBeNull();
  });
});
