import {
  useCallback,
  useEffect,
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
} from "react";
import { useLatest } from "../lib/useLatest";
import { isComposingKey } from "./layer/keys";

interface InlineEditKeyDownOptions {
  inputRef: RefObject<HTMLInputElement | null>;
  onCommit: () => void;
  onCancel: () => void;
}

// インライン編集入力のEnter確定・Escape取り消し。IME変換中のキーは扱わない。
// Escape は親の層（Ark UI の document capture）より先に window の capture で受け、
// 編集の取り消しだけにして、ダイアログなどの上の層へは渡さない。
export function useInlineEditKeyDown({ inputRef, onCommit, onCancel }: InlineEditKeyDownOptions) {
  const latest = useLatest({ onCommit, onCancel });

  useEffect(() => {
    const handle = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || isComposingKey(event)) return;
      if (!inputRef.current || event.target !== inputRef.current) return;
      event.preventDefault();
      event.stopPropagation();
      latest.current.onCancel();
    };
    window.addEventListener("keydown", handle, true);
    return () => window.removeEventListener("keydown", handle, true);
  }, [inputRef, latest]);

  return useCallback(
    (event: ReactKeyboardEvent<HTMLInputElement>) => {
      if (isComposingKey(event)) return;
      if (event.key === "Enter") latest.current.onCommit();
    },
    [latest],
  );
}
