import { useRef } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useInlineEditKeyDown } from "../../src/shared/ui/useInlineEditKeyDown";

function Row({
  editing,
  inputRef,
  onCancel,
}: {
  editing: boolean;
  inputRef: React.RefObject<HTMLInputElement | null>;
  onCancel: () => void;
}) {
  const onKeyDown = useInlineEditKeyDown({
    inputRef,
    active: editing,
    onCommit: () => {},
    onCancel,
  });
  return editing ? <input ref={inputRef} aria-label="編集" onKeyDown={onKeyDown} /> : <span />;
}

function Rows({ onCancels }: { onCancels: Array<() => void> }) {
  const sharedRef = useRef<HTMLInputElement | null>(null);
  return (
    <>
      {onCancels.map((onCancel, index) => (
        <Row key={index} editing={index === 1} inputRef={sharedRef} onCancel={onCancel} />
      ))}
    </>
  );
}

describe("useInlineEditKeyDown", () => {
  it("共有の ref を使う複数の行があっても、編集中の Escape で取り消しが1回だけ呼ばれる", () => {
    const cancels = [vi.fn(), vi.fn(), vi.fn()];
    render(<Rows onCancels={cancels} />);
    fireEvent.keyDown(screen.getByLabelText("編集"), { key: "Escape" });
    expect(cancels.map((cancel) => cancel.mock.calls.length)).toEqual([0, 1, 0]);
  });

  it("変換中の Escape では取り消さない", () => {
    const cancels = [vi.fn(), vi.fn()];
    render(<Rows onCancels={cancels} />);
    fireEvent.keyDown(screen.getByLabelText("編集"), { key: "Escape", keyCode: 229 });
    expect(cancels[1]).not.toHaveBeenCalled();
  });
});
