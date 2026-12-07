import { useCallback, useRef, useState, type ComponentType } from "react";
import type { LibraryQuery, QueryField } from "@mimimilli/shared";
import DateChoiceList from "./DateChoiceList";
import DurationEditor from "./DurationEditor";
import ExpressionViewer from "./ExpressionViewer";
import FlagEditor from "./FlagEditor";
import KeywordEditor from "./KeywordEditor";
import type { DateValue } from "./dateChoices";
import type { EditorProps } from "./types";
import { useFlush } from "./useFlush";

export type EditableField = Exclude<QueryField, "tags">;

/**
 * 日付の選択肢のポップオーバー。選ばれた丸をもう一度押したとき（null）は、その場で欄を外さず、何も選ばれていない状態にして
 * 開いたままにする（選び直せる）。閉じたときに何も選ばれていなければ、欄を外す（チップが消える）。
 */
function DateEditor<K extends "added" | "lastPlayed">(field: K) {
  return function Editor({ value, recent, apply, onFlush, close }: EditorProps<K>) {
    const [cleared, setCleared] = useState(false);
    const clearedRef = useRef(false);
    clearedRef.current = cleared;
    const childFlush = useRef<(() => void) | null>(null);
    const onChildFlush = useCallback((flush: (() => void) | null) => {
      childFlush.current = flush;
    }, []);
    useFlush(onFlush, () => {
      childFlush.current?.();
      if (clearedRef.current) apply(null as LibraryQuery[K]);
    });
    return (
      <DateChoiceList
        field={field}
        value={cleared ? null : (value as DateValue)}
        recent={recent as readonly DateValue[]}
        apply={(next) => {
          setCleared(next === null);
          clearedRef.current = next === null;
          return next === null ? { ok: true } : apply(next as LibraryQuery[K]);
        }}
        onFlush={onChildFlush}
        onCommitted={close}
      />
    );
  };
}

/**
 * チップのポップオーバーの中身。欄を QueryField で網羅する別の表（React の部品を持つため、QUERY_FIELD_UI とは分ける）。
 * タグのチップは同じ prefix のタグへ置き換えるポップオーバー（TagChip）を持つので、ここには含めない
 */
export const QUERY_FIELD_EDITORS: { [K in EditableField]: ComponentType<EditorProps<K>> } = {
  keyword: KeywordEditor,
  added: DateEditor("added"),
  lastPlayed: DateEditor("lastPlayed"),
  duration: DurationEditor,
  bookmarked: FlagEditor,
  error: FlagEditor,
  extra: ExpressionViewer,
};
