// ConfirmDialog の開閉・確認・キャンセルのコンポーネントテスト。
import { createElement } from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import ConfirmDialog from "../../src/shared/ui/dialog/ConfirmDialog";
import { inPresence, pressBackdrop, pressEscape } from "./dialogTestUtils";

function renderConfirmDialog(
  overrides: Partial<{
    onConfirm: () => void;
    onCancel: () => void;
  }> = {},
) {
  const onConfirm = overrides.onConfirm ?? vi.fn();
  const onCancel = overrides.onCancel ?? vi.fn();
  render(
    inPresence(
      createElement(ConfirmDialog, {
        title: "保護タグの削除",
        message: "「cv/水瀬なずな」は保護された分類のタグです。削除しますか？",
        confirmLabel: "削除する",
        onConfirm,
        onCancel,
      }),
    ),
  );
  return { onConfirm, onCancel };
}

describe("ConfirmDialog", () => {
  it("開いたときキャンセルボタンにフォーカスする", async () => {
    renderConfirmDialog();
    await waitFor(() => expect(document.activeElement).toHaveTextContent("キャンセル"));
  });

  it("確認ボタンで onConfirm を呼ぶ", () => {
    const { onConfirm, onCancel } = renderConfirmDialog();
    fireEvent.click(screen.getByRole("button", { name: "削除する" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("キャンセルボタンで onCancel を呼ぶ", () => {
    const { onConfirm, onCancel } = renderConfirmDialog();
    fireEvent.click(screen.getByRole("button", { name: "キャンセル" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("Escapeで onCancel を呼ぶ", async () => {
    const { onConfirm, onCancel } = renderConfirmDialog();
    expect(screen.getByRole("alertdialog", { name: "保護タグの削除" })).toBeInTheDocument();
    await pressEscape();
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("backdropクリックでは閉じない（alertdialog）", async () => {
    const { onCancel } = renderConfirmDialog();
    await pressBackdrop();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("パネル内側のクリックでは閉じない", () => {
    const { onCancel } = renderConfirmDialog();
    fireEvent.click(
      screen.getByText("「cv/水瀬なずな」は保護された分類のタグです。削除しますか？"),
    );
    expect(onCancel).not.toHaveBeenCalled();
  });
});
