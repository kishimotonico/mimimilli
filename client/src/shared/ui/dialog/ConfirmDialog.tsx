// 破壊的操作の確認ダイアログ。保護タグを外す確認（ADR-0005: ソフトガード）などに使う。
import { useRef } from "react";
import Button from "../Button";
import Modal from "./Modal";

interface ConfirmDialogProps {
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  /** 開いた元が消えているときの戻し先 */
  fallbackFocus?: () => HTMLElement | null;
}

export default function ConfirmDialog({
  title,
  message,
  confirmLabel,
  onConfirm,
  onCancel,
  fallbackFocus,
}: ConfirmDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);

  return (
    <Modal
      onClose={onCancel}
      initialFocusEl={() => cancelRef.current}
      fallbackFocus={fallbackFocus}
      size="alert"
      label={title}
    >
      <span className="font-sans text-[13.5px] font-semibold text-ink-0">{title}</span>
      <p className="m-0 text-body leading-[1.7] text-ink-1">{message}</p>
      <div className="mt-1 flex justify-end gap-2">
        <Button ref={cancelRef} variant="quiet" size="md" onClick={onCancel}>
          キャンセル
        </Button>
        <Button variant="danger" size="md" onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}
