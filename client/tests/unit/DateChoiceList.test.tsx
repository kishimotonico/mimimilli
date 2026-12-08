import { useState } from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EMPTY_QUERY, tryNormalizeQuery } from "@mimimilli/shared";
import DateChoiceList from "../../src/entities/library/ui/chipEditors/DateChoiceList";
import type { DateValue } from "../../src/entities/library/ui/chipEditors/dateChoices";

afterEach(cleanup);

function Harness({
  initial,
  onApply,
  recent = [],
  field = "lastPlayed",
}: {
  initial: DateValue | null;
  onApply: (next: DateValue | null) => void;
  recent?: DateValue[];
  field?: "added" | "lastPlayed";
}) {
  const [value, setValue] = useState<DateValue | null>(initial);
  return (
    <DateChoiceList
      field={field}
      value={value}
      recent={recent}
      apply={(next) => {
        // 値の検証は shared の欄のスキーマ（始め ≤ 終わり・日数の範囲）に通す
        const result = tryNormalizeQuery({ ...EMPTY_QUERY, [field]: next as never });
        if (!result.ok) return { ok: false, message: result.message };
        onApply(next);
        setValue(next);
        return { ok: true };
      }}
    />
  );
}

const radio = (name: string) => screen.getByRole("radio", { name });

describe("DateChoiceList", () => {
  it("最終再生は、相対の期間 → 日付の範囲 → あり・なしの順で、今の値の行が選ばれている", () => {
    render(<Harness initial={{ kind: "before", days: 30 }} onApply={vi.fn()} />);

    expect(screen.getAllByRole("radio").map((item) => item.getAttribute("aria-label"))).toEqual([
      "日以内",
      "日より前",
      "日付の範囲",
      "再生したことがある",
      "再生したことがない",
    ]);
    expect(radio("日より前")).toBeChecked();
    expect(screen.getByRole("textbox", { name: "日より前の日数" })).toHaveValue("30");
  });

  it("行を行き来しても打った値が消えず、戻ると効かせ直す。選んだ行の丸をもう一度押すと外れる", async () => {
    const onApply = vi.fn();
    render(<Harness initial={{ kind: "before", days: 30 }} onApply={onApply} />);
    const within = screen.getByRole("textbox", { name: "日以内の日数" });

    // 空の行を選んでも効かない（選ばれるだけ）
    await userEvent.click(radio("日以内"));
    expect(radio("日以内")).toBeChecked();
    expect(onApply).not.toHaveBeenCalled();

    await userEvent.type(within, "7");
    await userEvent.keyboard("{Enter}");
    expect(onApply).toHaveBeenLastCalledWith({ kind: "within", days: 7 });

    // 別の行へ移っても、前の行の入力は残る
    await userEvent.click(screen.getByRole("textbox", { name: "日より前の日数" }));
    expect(radio("日より前")).toBeChecked();
    expect(within).toHaveValue("7");
    expect(onApply).toHaveBeenLastCalledWith({ kind: "before", days: 30 });

    // 前の行の丸を押すと、残っていた値で選び直す
    await userEvent.click(radio("日以内"));
    expect(onApply).toHaveBeenLastCalledWith({ kind: "within", days: 7 });

    // 選ばれた行の丸をもう一度押すと外れる
    await userEvent.click(radio("日以内"));
    expect(onApply).toHaveBeenLastCalledWith(null);
    expect(
      screen
        .getAllByRole("radio")
        .every((item) => !item.getAttribute("aria-checked")?.includes("true")),
    ).toBe(true);
    expect(within).toHaveValue("7");
  });

  it("年の行も、ほかの入力と同じ規則にそろう。トリガーにフォーカスすると行が選ばれ、選ばれていない間は薄い（入力と同じ class）", async () => {
    const onApply = vi.fn();
    render(<Harness field="added" initial={{ kind: "within", days: 7 }} onApply={onApply} />);
    const trigger = screen.getByRole("combobox", { name: "年" });
    const row = trigger.closest(".mll-choice__row")!;

    expect(trigger).toHaveClass("mll-ce__input");
    expect(trigger).toHaveAttribute("data-choice-input");
    expect(row).not.toHaveClass("is-selected");
    expect(radio("日以内")).toBeChecked();

    await userEvent.click(trigger);

    expect(radio("年")).toBeChecked();
    expect(row).toHaveClass("is-selected");
    expect(onApply).not.toHaveBeenCalled();
  });

  it("「再生したことがある・ない」は押したときに効く", async () => {
    const onApply = vi.fn();
    render(<Harness initial={{ kind: "within", days: 7 }} onApply={onApply} />);

    await userEvent.click(screen.getByRole("button", { name: "再生したことがない" }));

    expect(onApply).toHaveBeenLastCalledWith({ kind: "missing" });
    expect(radio("再生したことがない")).toBeChecked();
  });

  it("日付の範囲は 3 つの書き方を受け、片方は空でもよい", async () => {
    const onApply = vi.fn();
    render(<Harness initial={null} onApply={onApply} />);
    const from = screen.getByRole("textbox", { name: "始めの日付" });
    const to = screen.getByRole("textbox", { name: "終わりの日付" });

    await userEvent.type(from, "20261201");
    await userEvent.keyboard("{Enter}");
    expect(onApply).toHaveBeenLastCalledWith({ kind: "range", from: "2026-12-01", to: null });

    await userEvent.type(to, "2026-12-07");
    await userEvent.keyboard("{Enter}");
    expect(onApply).toHaveBeenLastCalledWith({
      kind: "range",
      from: "2026-12-01",
      to: "2026-12-07",
    });

    await userEvent.clear(from);
    await userEvent.type(from, "2026/12/03");
    await userEvent.keyboard("{Enter}");
    expect(onApply).toHaveBeenLastCalledWith({
      kind: "range",
      from: "2026-12-03",
      to: "2026-12-07",
    });
  });

  it("始めが終わりより後なら、2つの入力の枠を danger にして効かせない。読めない日付も同じ", async () => {
    const onApply = vi.fn();
    render(<Harness initial={null} onApply={onApply} />);
    const from = screen.getByRole("textbox", { name: "始めの日付" });
    const to = screen.getByRole("textbox", { name: "終わりの日付" });

    await userEvent.type(from, "2026/12/10");
    await userEvent.type(to, "2026/12/01");
    // 打っただけで、枠は danger になる（効かせるのは Enter）
    expect(from).toHaveAttribute("aria-invalid", "true");
    expect(onApply).toHaveBeenCalledTimes(1);
    await userEvent.keyboard("{Enter}");

    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply).toHaveBeenLastCalledWith({ kind: "range", from: "2026-12-10", to: null });
    expect(from).toHaveAttribute("aria-invalid", "true");
    expect(to).toHaveAttribute("aria-invalid", "true");
    expect(from.closest(".mll-datefield")).toHaveAttribute("data-invalid", "true");

    await userEvent.clear(to);
    await userEvent.type(to, "2026/02/30");
    await userEvent.keyboard("{Enter}");
    expect(to).toHaveAttribute("aria-invalid", "true");
    expect(onApply).toHaveBeenCalledTimes(1);
  });

  it("最近使った値は、あれば行ごと出し、押すと効く。無ければ出さない", async () => {
    const onApply = vi.fn();
    const { unmount } = render(<Harness initial={null} onApply={onApply} />);
    expect(screen.queryByText("最近")).toBeNull();
    unmount();

    render(
      <Harness
        initial={null}
        onApply={onApply}
        recent={[
          { kind: "within", days: 7 },
          { kind: "before", days: 30 },
        ]}
      />,
    );
    const recent = screen.getByText("最近").closest(".mll-ce__recent") as HTMLElement;
    expect(
      within(recent)
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual(["7日以内", "30日より前"]);

    await userEvent.click(within(recent).getByRole("button", { name: "30日より前" }));

    expect(onApply).toHaveBeenLastCalledWith({ kind: "before", days: 30 });
    expect(screen.getByRole("textbox", { name: "日より前の日数" })).toHaveValue("30");
  });
});
