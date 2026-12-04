import { useEffect, useRef, useState, type FocusEvent } from "react";
import { toSafeExternalUrlHref, type UrlEntry } from "@mimimilli/shared";
import { I } from "../../../../shared/ui/Icon";
import IconButton from "../../../../shared/ui/IconButton";
import TextInput from "../../../../shared/ui/TextInput";
import { useInlineEditKeyDown } from "../../../../shared/ui/useInlineEditKeyDown";
import { readUrlDraft } from "../../model/workInlineEdit";
import { SAVING_BUSY_MESSAGE, type WorkPageEditor } from "./useWorkPageEditor";

interface WorkUrlsFieldProps {
  urls: UrlEntry[];
  /** 行のホバーの ✎・× と見出し横の ＋ でその場で編集する */
  editor: Pick<
    WorkPageEditor,
    "canEditSource" | "isSaving" | "saveUrl" | "reportIfLeft" | "showError"
  >;
}

/** 編集中の行。index が null なら末尾へ追加する行。before は編集を始めたときの値 */
type UrlEditing =
  | { index: null; before: null; draft: UrlEntry }
  | { index: number; before: UrlEntry; draft: UrlEntry };

const ADD_TARGET = "add";

function UrlLink({ entry }: { entry: UrlEntry }) {
  const href = toSafeExternalUrlHref(entry.url);
  if (!href) {
    return (
      <span className="mle-prv__link is-plain">
        <span>{entry.label}</span>
      </span>
    );
  }
  return (
    <a className="mle-prv__link" href={href} target="_blank" rel="noreferrer" title={entry.url}>
      <span>{entry.label}</span>
      <I.ext size={10} />
    </a>
  );
}

/** 情報欄の「関連URL」。普段はラベルだけのリンクで、入力欄は押してから出す */
export function WorkUrlsField({ urls, editor }: WorkUrlsFieldProps) {
  const [editing, setEditing] = useState<UrlEditing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const savingRef = useRef(false);
  const editingRef = useRef(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLInputElement>(null);
  const urlRef = useRef<HTMLInputElement>(null);
  const focusTargetRef = useRef<string | null>(null);
  const canEdit = editor.canEditSource;
  const isEditing = editing !== null;

  useEffect(() => {
    if (isEditing) {
      labelRef.current?.focus();
      return;
    }
    const target = focusTargetRef.current;
    if (target === null) return;
    focusTargetRef.current = null;
    const focusable = (name: string) =>
      rootRef.current?.querySelector<HTMLButtonElement>(`[data-url-focus="${name}"]`);
    (focusable(target) ?? focusable(ADD_TARGET))?.focus({ preventScroll: true });
  }, [isEditing]);

  const start = (index: number | null) => {
    if (editor.isSaving) return;
    const before = index === null ? undefined : urls[index];
    if (index !== null && !before) return;
    editingRef.current = true;
    setError(null);
    setEditing(
      index === null || !before
        ? { index: null, before: null, draft: { label: "", url: "" } }
        : { index, before, draft: { ...before } },
    );
  };

  const close = (returnFocus: boolean) => {
    if (returnFocus && editing) {
      focusTargetRef.current = editing.index === null ? ADD_TARGET : String(editing.index);
    }
    editingRef.current = false;
    setEditing(null);
    setError(null);
  };

  const commit = async (via: "enter" | "blur") => {
    if (!editing || !editingRef.current || savingRef.current) return;
    const returnFocus = via === "enter";
    const read = readUrlDraft(editing.draft);
    if (read.kind === "cancel") {
      close(returnFocus);
      return;
    }
    if (read.kind === "invalid") {
      setError(read.message);
      if (returnFocus) urlRef.current?.focus();
      return;
    }
    const { before } = editing;
    if (before && before.label === read.entry.label && before.url === read.entry.url) {
      close(returnFocus);
      return;
    }
    savingRef.current = true;
    setIsSaving(true);
    const result = await editor.saveUrl(
      editing.index === null
        ? { kind: "add", entry: read.entry }
        : { kind: "change", index: editing.index, before: editing.before, after: read.entry },
    );
    savingRef.current = false;
    if (editor.reportIfLeft(result)) return;
    setIsSaving(false);
    if (result.status === "saved" || result.status === "blocked") {
      close(returnFocus);
      return;
    }
    if (result.status === "failed" && result.lost) {
      editor.showError(result.message);
      close(true);
      return;
    }
    setError(result.status === "failed" ? result.message : SAVING_BUSY_MESSAGE);
    if (result.status === "failed") labelRef.current?.focus();
  };

  const cancel = () => {
    if (!savingRef.current) close(true);
  };
  const keyDownOptions = {
    active: isEditing,
    onCommit: () => void commit("enter"),
    onCancel: cancel,
  };
  const onLabelKeyDown = useInlineEditKeyDown({
    inputRef: labelRef,
    ...keyDownOptions,
    onCommit: () => {
      // 名前だけ入れた段階の Enter は URL 欄へ進むだけで、検証エラーにしない
      if (editing && editing.draft.label.trim() && !editing.draft.url.trim()) {
        urlRef.current?.focus();
        return;
      }
      void commit("enter");
    },
  });
  const onUrlKeyDown = useInlineEditKeyDown({ inputRef: urlRef, ...keyDownOptions });

  const remove = async (index: number) => {
    if (editor.isSaving) return;
    const entry = urls[index];
    if (!entry) return;
    const result = await editor.saveUrl({ kind: "remove", index, entry });
    if (result.status === "saved") {
      rootRef.current
        ?.querySelector<HTMLButtonElement>(`[data-url-focus="${ADD_TARGET}"]`)
        ?.focus({ preventScroll: true });
    }
  };

  const onEditBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    void commit("blur");
  };

  const editRow = editing && (
    <div className="mle-prv__lnkedit" onBlur={onEditBlur}>
      <TextInput
        ref={labelRef}
        font="jp"
        surface={1}
        className="h-[26px] rounded-[5px] px-2"
        aria-label="URLの名前"
        placeholder="名前"
        value={editing.draft.label}
        readOnly={isSaving}
        onChange={(event) =>
          setEditing({ ...editing, draft: { ...editing.draft, label: event.target.value } })
        }
        onKeyDown={onLabelKeyDown}
      />
      <TextInput
        ref={urlRef}
        font="mono"
        surface={1}
        className="h-[26px] rounded-[5px] px-2"
        aria-label="URL"
        aria-invalid={error !== null}
        placeholder="https://"
        value={editing.draft.url}
        readOnly={isSaving}
        onChange={(event) =>
          setEditing({ ...editing, draft: { ...editing.draft, url: event.target.value } })
        }
        onKeyDown={onUrlKeyDown}
      />
      {error && (
        <p className="mle-prv__edit-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );

  return (
    <div ref={rootRef} className="mle-prv__fld">
      <div className="mle-prv__fld-label">
        関連URL
        <IconButton
          icon={I.add}
          label="関連URLを追加"
          size="xs"
          tone="faint"
          className="mle-prv__fld-add h-[18px] w-[18px]"
          data-url-focus={ADD_TARGET}
          disabled={!canEdit}
          aria-disabled={editor.isSaving}
          onClick={() => start(null)}
        />
      </div>
      <div className="mle-prv__fld-value">
        {urls.map((entry, index) =>
          editing?.index === index ? (
            <div key={index}>{editRow}</div>
          ) : (
            <div key={index} className="mle-prv__lnkrow">
              <UrlLink entry={entry} />
              <span className="mle-prv__lnkrow-ops">
                <IconButton
                  icon={I.edit}
                  label={`「${entry.label}」を編集`}
                  size="xs"
                  tone="muted"
                  data-url-focus={index}
                  disabled={!canEdit}
                  aria-disabled={editor.isSaving}
                  onClick={() => start(index)}
                />
                <IconButton
                  icon={I.x}
                  label={`「${entry.label}」を削除`}
                  size="xs"
                  tone="muted"
                  disabled={!canEdit}
                  aria-disabled={editor.isSaving}
                  onClick={() => void remove(index)}
                />
              </span>
            </div>
          ),
        )}
        {editing?.index === null && editRow}
        {urls.length === 0 && editing?.index !== null && (
          <span className="mle-prv__fld-none">なし</span>
        )}
      </div>
    </div>
  );
}
