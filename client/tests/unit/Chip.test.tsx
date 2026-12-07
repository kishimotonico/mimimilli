import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import Chip, { ChipSegments } from "../../src/shared/ui/chip/Chip";
import { I } from "../../src/shared/ui/Icon";

describe("Chip", () => {
  it("全種類に × があり、押すと onRemove を呼ぶ", async () => {
    const onRemove = vi.fn();
    render(
      <>
        <Chip variant="label" onRemove={onRemove} removeLabel="A を解除">
          a
        </Chip>
        <Chip variant="tag" onRemove={onRemove} removeLabel="B を解除">
          b
        </Chip>
        <Chip variant="operator" cell="NOT" onRemove={onRemove} removeLabel="C を解除">
          c
        </Chip>
      </>,
    );

    for (const name of ["A を解除", "B を解除", "C を解除"]) {
      await userEvent.click(screen.getByRole("button", { name }));
    }

    expect(onRemove).toHaveBeenCalledTimes(3);
  });

  it("演算子のセルは表示だけ（ボタンでなく、押しても何も起きない）。右の部分と同じ行に並ぶ", async () => {
    const onRemove = vi.fn();
    render(
      <Chip variant="operator" cell="NOT" onRemove={onRemove} removeLabel="x を解除">
        タグ: ASMR
      </Chip>,
    );
    const cell = screen.getByText("NOT");

    await userEvent.click(cell);

    expect(onRemove).not.toHaveBeenCalled();
    expect(cell.closest("button")).toBeNull();
    expect(cell.parentElement).toHaveClass("mll-chip--operator");
    expect(cell.nextElementSibling).toHaveClass("mll-chip__right");
  });

  it("保存と違うチップだけ × の左に点を出す。open でクラスが付く", () => {
    const { container, rerender } = render(
      <Chip variant="label" onRemove={vi.fn()} removeLabel="x を解除">
        a
      </Chip>,
    );
    expect(container.querySelector(".mll-chip__dot")).toBeNull();

    rerender(
      <Chip variant="label" modified open onRemove={vi.fn()} removeLabel="x を解除">
        a
      </Chip>,
    );

    const dot = container.querySelector(".mll-chip__dot")!;
    expect(dot.nextElementSibling).toBe(screen.getByRole("button", { name: "x を解除" }));
    expect(container.firstElementChild).toHaveClass("is-open");
  });

  it("ChipSegments: 頭（ラベル）を値と分け、演算子は薄い要素にする", () => {
    const { container } = render(
      <ChipSegments
        head={false}
        segments={[
          { kind: "label", text: "タグ:" },
          { kind: "value", text: " 添い寝" },
          { kind: "op", text: " or " },
        ]}
      />,
    );

    expect(container.querySelectorAll(".mll-chip__dim")).toHaveLength(2);
    expect(container.textContent).toBe("タグ: 添い寝 or ");

    const withHead = render(
      <ChipSegments
        head
        segments={[
          { kind: "label", text: "追加日:" },
          { kind: "value", text: " 7日以内" },
        ]}
      />,
    );
    expect(withHead.container.querySelector(".mll-chip__head")!.textContent).toBe("追加日:");
    expect(withHead.container.querySelector(".mll-chip__value")!.textContent).toBe("7日以内");
  });

  it("NOT・条件式の右の部分は、頭と値を gap のない同じ要素に置く（頭のあとの余白は 0.3em だけ）", () => {
    const { container } = render(
      <Chip variant="operator" cell="NOT" modified onRemove={vi.fn()} removeLabel="x を解除">
        <span className="mll-chip__head">タグ:</span>
        <span className="mll-chip__value">ASMR</span>
      </Chip>,
    );

    const head = container.querySelector(".mll-chip__head")!;
    expect(head.textContent).toBe("タグ:");
    expect(head.parentElement).toHaveClass("mll-chip__main");
    expect(head.nextElementSibling).toHaveClass("mll-chip__value");
    // 点と × だけが、gap のある外側（.mll-chip__right）に並ぶ
    expect(head.parentElement!.parentElement).toHaveClass("mll-chip__right");
    expect(container.querySelector(".mll-chip__dot")!.parentElement).toHaveClass("mll-chip__right");
  });

  it("キーワードの頭は虫眼鏡", () => {
    const { container } = render(
      <Chip variant="label" icon={I.search} onRemove={vi.fn()} removeLabel="x を解除">
        耳かき
      </Chip>,
    );

    expect(container.querySelector(".mll-chip__icon")).not.toBeNull();
  });

  it("trigger を渡すと本文がポップオーバーのボタンになり、× とは別に押せる。NOT のセルは押せない", async () => {
    const onClick = vi.fn();
    const onRemove = vi.fn();
    render(
      <Chip
        variant="operator"
        cell="NOT"
        open
        trigger={{ id: "t1", label: "ASMR を開く", onClick, caret: true }}
        onRemove={onRemove}
        removeLabel="ASMR を解除"
      >
        ASMR
      </Chip>,
    );

    const trigger = screen.getByRole("button", { name: "ASMR を開く" });
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(trigger).toHaveAttribute("id", "t1");
    await userEvent.click(trigger);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onRemove).not.toHaveBeenCalled();
    expect(screen.getByText("NOT").closest("button")).toBeNull();
  });
});
