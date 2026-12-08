import type { KeyboardEvent } from "react";
import { isComposingKey } from "../../../../shared/ui/layer/keys";

/** Enter で確定する。日本語入力の変換中の Enter（変換の確定）では確定しない */
export function onEnterCommit(commit: () => void) {
  return (event: KeyboardEvent) => {
    if (event.key !== "Enter" || isComposingKey(event)) return;
    event.preventDefault();
    commit();
  };
}
