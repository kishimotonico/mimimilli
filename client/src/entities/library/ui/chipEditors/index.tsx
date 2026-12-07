import type { ComponentType } from "react";
import type { LibraryQuery, QueryField } from "@mimimilli/shared";
import DateChoiceList from "./DateChoiceList";
import DurationEditor from "./DurationEditor";
import ExpressionViewer from "./ExpressionViewer";
import FlagEditor from "./FlagEditor";
import KeywordEditor from "./KeywordEditor";
import type { DateValue } from "./dateChoices";
import type { EditorProps } from "./types";

export type EditableField = Exclude<QueryField, "tags">;

function DateEditor<K extends "added" | "lastPlayed">(field: K) {
  return function Editor({ value, recent, apply, onFlush, close }: EditorProps<K>) {
    return (
      <DateChoiceList
        field={field}
        value={value as DateValue}
        recent={recent as readonly DateValue[]}
        apply={(next) => apply(next as LibraryQuery[K])}
        onFlush={onFlush}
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
