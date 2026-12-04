import { useEffect, useRef, useState } from "react";
import { cn } from "../../../../shared/lib/cn";
import { I } from "../../../../shared/ui/Icon";
import IconButton from "../../../../shared/ui/IconButton";
import { NO_AUTOFILL_PROPS } from "../../../../shared/ui/noAutofill";
import { isComposingKey } from "../../../../shared/ui/layer/keys";
import { useInlineEditKeyDown } from "../../../../shared/ui/useInlineEditKeyDown";
import { SAVING_BUSY_MESSAGE, type WorkPageEditor } from "./useWorkPageEditor";
import { workTitleScale } from "./workTitleScale";

interface WorkTitleEditorProps {
  title: string;
  editor: Pick<
    WorkPageEditor,
    "snapshot" | "canEditSource" | "isSaving" | "saveTitle" | "reportIfLeft"
  >;
}

/** 貼り付けや IME で入った改行は空白1つにする */
const flattenNewlines = (value: string) => value.replace(/[\r\n]+/g, " ");

/**
 * 作品ページのタイトル。ホバーで出る ✎ から、見出しと同じ大きさで内容に合わせて高さが伸びる入力欄にし、
 * Enter・フォーカス外で保存、Esc で取り消す
 */
export function WorkTitleEditor({ title, editor }: WorkTitleEditorProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const savingRef = useRef(false);
  const editingRef = useRef(false);
  /** 入力を開いたときのタイトル。null は競合のあとで、今の source を基準にする */
  const openedTitleRef = useRef<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const penRef = useRef<HTMLButtonElement>(null);
  const focusPenRef = useRef(false);
  const isEditing = draft !== null;
  const scale = workTitleScale(title);
  useEffect(() => {
    if (isEditing) {
      const input = inputRef.current;
      input?.focus();
      input?.setSelectionRange(input.value.length, input.value.length);
      return;
    }
    if (focusPenRef.current) {
      focusPenRef.current = false;
      penRef.current?.focus({ preventScroll: true });
    }
  }, [isEditing]);

  const start = (value: string) => {
    editingRef.current = true;
    openedTitleRef.current = value;
    setDraft(value);
  };

  const close = (returnFocus: boolean) => {
    editingRef.current = false;
    focusPenRef.current = returnFocus;
    setDraft(null);
    setError(null);
  };

  const commit = async (via: "enter" | "blur") => {
    if (draft === null || !editingRef.current || savingRef.current) return;
    const next = draft.trim();
    // 競合のあとは、読み直した今のタイトルを基準にもう一度保存できる
    const opened = openedTitleRef.current ?? editor.snapshot?.title;
    if (!next || opened === undefined || next === opened) {
      close(via === "enter");
      return;
    }
    savingRef.current = true;
    setIsSaving(true);
    const result = await editor.saveTitle(next, opened);
    savingRef.current = false;
    if (editor.reportIfLeft(result)) return;
    setIsSaving(false);
    if (result.status === "saved" || result.status === "blocked") {
      close(via === "enter");
      return;
    }
    if (result.status === "failed" && result.conflict) openedTitleRef.current = null;
    setError(result.status === "failed" ? result.message : SAVING_BUSY_MESSAGE);
    if (result.status === "failed") inputRef.current?.focus();
  };

  const onKeyDown = useInlineEditKeyDown({
    inputRef,
    active: isEditing,
    onCommit: () => void commit("enter"),
    onCancel: () => {
      if (!savingRef.current) close(true);
    },
  });

  if (isEditing) {
    return (
      <div className="mle-wp__title-edit">
        <textarea
          ref={inputRef}
          className={cn("mle-wp__title-input", `is-${scale}`)}
          aria-label="タイトル"
          aria-invalid={error !== null}
          rows={1}
          value={draft}
          readOnly={isSaving}
          {...NO_AUTOFILL_PROPS}
          onChange={(event) => {
            const input = event.target;
            const flat = flattenNewlines(input.value);
            if (flat !== input.value) {
              const caret = flattenNewlines(input.value.slice(0, input.selectionStart)).length;
              input.value = flat;
              input.setSelectionRange(caret, caret);
            }
            setDraft(flat);
          }}
          onKeyDown={(event) => {
            onKeyDown(event);
            if (event.key === "Enter" && !isComposingKey(event)) event.preventDefault();
          }}
          onBlur={() => void commit("blur")}
        />
        {error && (
          <p className="mle-prv__edit-error" role="alert">
            {error}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="mle-prv__title-row">
      <h1 className={cn("mle-prv__title", `is-${scale}`)}>{title}</h1>
      <IconButton
        ref={penRef}
        icon={I.edit}
        label="タイトルを変更"
        size="xs"
        tone="muted"
        className="mle-wp__title-pen"
        disabled={!editor.canEditSource}
        aria-disabled={editor.isSaving}
        onClick={() => {
          if (editor.snapshot && !editor.isSaving) start(editor.snapshot.title);
        }}
      />
    </div>
  );
}
