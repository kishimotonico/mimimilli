import {
  useCallback,
  useEffect,
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
} from "react";
import { useLatest } from "../lib/useLatest";
import { isComposingKey } from "./layer/keys";

interface InlineEditKeyDownOptions {
  inputRef: RefObject<HTMLInputElement | HTMLTextAreaElement | null>;
  /** 編集中の間だけ Escape の購読を持つ。入力欄を描く行が複数あっても、購読は編集中の1つだけになる */
  active: boolean;
  onCommit: () => void;
  onCancel: () => void;
}

// インライン編集入力のEnter確定・Escape取り消し。IME変換中のキーは扱わない。
// Escape は親の層（Ark UI の document capture）より先に window の capture で受け、
// 編集の取り消しだけにして、ダイアログなどの上の層へは渡さない。
export function useInlineEditKeyDown({
  inputRef,
  active,
  onCommit,
  onCancel,
}: InlineEditKeyDownOptions) {
  const latest = useLatest({ onCommit, onCancel });

  useEffect(() => {
    if (!active) return;
    const handle = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || isComposingKey(event)) return;
      if (!inputRef.current || event.target !== inputRef.current) return;
      event.preventDefault();
      event.stopPropagation();
      latest.current.onCancel();
    };
    window.addEventListener("keydown", handle, true);
    return () => window.removeEventListener("keydown", handle, true);
  }, [active, inputRef, latest]);

  return useCallback(
    (event: ReactKeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (isComposingKey(event)) return;
      if (event.key === "Enter") latest.current.onCommit();
    },
    [latest],
  );
}
