import { useEffect, useRef } from "react";
import { I } from "../../../shared/ui/Icon";
import IconButton from "../../../shared/ui/IconButton";
import { isComposingKey } from "../../../shared/ui/layer/keys";
import { NO_AUTOFILL_PROPS } from "../../../shared/ui/noAutofill";
import { useInlineEditKeyDown } from "../../../shared/ui/useInlineEditKeyDown";

interface PlaylistTitleProps {
  name: string;
  pinned: boolean;
  renaming: boolean;
  onStartRename: () => void;
  /** 空でなく、変わった名前で確定したとき */
  onCommit: (name: string) => void;
  onEndRename: () => void;
}

/** プレイリストの名前。ホバーで出る ✎ からその場で直し、Enter・フォーカス外で確定、Esc で取り消す */
export default function PlaylistTitle({
  name,
  pinned,
  renaming,
  onStartRename,
  onCommit,
  onEndRename,
}: PlaylistTitleProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const finished = useRef(false);
  const penRef = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);

  useEffect(() => {
    if (renaming) {
      finished.current = false;
      inputRef.current?.focus();
      inputRef.current?.select();
    } else if (returnFocus.current) {
      returnFocus.current = false;
      penRef.current?.focus({ preventScroll: true });
    }
  }, [renaming]);

  const finish = (commit: boolean, viaKey: boolean) => {
    if (finished.current) return;
    finished.current = true;
    returnFocus.current = viaKey;
    const next = inputRef.current?.value.trim() ?? "";
    if (commit && next !== "" && next !== name) onCommit(next);
    onEndRename();
  };
  const onKeyDown = useInlineEditKeyDown({
    inputRef,
    active: renaming,
    onCommit: () => finish(true, true),
    onCancel: () => finish(false, true),
  });

  if (renaming) {
    return (
      <input
        ref={inputRef}
        className="m-0 h-[31px] min-w-0 flex-1 rounded-1 border border-line bg-paper-1 px-1.5 text-[24px] leading-[1.3] font-semibold tracking-[0.005em] text-ink-0 outline-none focus-visible:border-acc"
        defaultValue={name}
        aria-label="プレイリストの名前"
        {...NO_AUTOFILL_PROPS}
        onKeyDown={(event) => {
          onKeyDown(event);
          // 確定で ✎ へ戻すフォーカスが、同じ Enter のクリックを受けないようにする
          if (event.key === "Enter" && !isComposingKey(event)) event.preventDefault();
        }}
        onBlur={() => finish(true, false)}
      />
    );
  }

  return (
    <div className="group flex min-w-0 items-center gap-1.5">
      <h1 className="m-0 truncate text-[24px] leading-[1.3] font-semibold tracking-[0.005em]">
        {name}
      </h1>
      {pinned && <I.pin size={14} className="shrink-0 text-ink-3" />}
      <IconButton
        ref={penRef}
        icon={I.edit}
        label="名前を変更"
        size="xs"
        tone="muted"
        className="shrink-0 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
        onClick={onStartRename}
      />
    </div>
  );
}
