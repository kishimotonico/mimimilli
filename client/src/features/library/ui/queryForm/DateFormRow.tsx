import { useCallback } from "react";
import type { LibraryQuery } from "@mimimilli/shared";
import DateChoiceList from "../../../../entities/library/ui/chipEditors/DateChoiceList";
import type { DateValue } from "../../../../entities/library/ui/chipEditors/dateChoices";
import { useFieldPopover } from "../../../../entities/library/ui/chipEditors/useFieldPopover";
import { QUERY_FIELD_UI } from "../../../../entities/library/queryFields";
import type { FormRowProps } from "./types";

/** 値のボタンに出す文言（チップの値と同じ。頭の種類は除く）。空のときは空 */
function valueText(field: "added" | "lastPlayed", value: DateValue | null): string {
  if (value === null) return "";
  return QUERY_FIELD_UI[field]
    .chipSegments(value as never)
    .filter((segment) => segment.kind !== "label")
    .map((segment) => segment.text)
    .join("")
    .trim();
}

/** 追加日・最終再生の行。値のボタン（`[7日以内 ▾]`）を押すと、チップと同じ日付の選択肢のポップオーバーが開く */
export default function DateFormRow<K extends "added" | "lastPlayed">({
  field,
  value,
  onChange,
  disabled,
}: FormRowProps<K> & { field: K }) {
  const commit = useCallback((next: never) => onChange(next), [onChange]);
  const popover = useFieldPopover({
    field,
    commit,
    // 条件のモーダルでは、記録は「適用」のときに行う。値の変更は下書きに書くだけで、route・履歴には触らない
    recordOnClose: false,
    closeOnHistoryApply: false,
    label: `${QUERY_FIELD_UI[field].label}を選ぶ`,
    render: ({ recent, apply, onFlush, close }) => (
      <DateChoiceList
        field={field}
        value={value as DateValue | null}
        recent={recent as readonly DateValue[]}
        apply={(next) => apply(next as never)}
        onFlush={onFlush}
        onCommitted={close}
      />
    ),
  });
  return (
    <>
      <button
        type="button"
        id={popover.triggerId}
        className="mll-qf__vb"
        aria-label={QUERY_FIELD_UI[field].label}
        aria-haspopup="dialog"
        aria-expanded={popover.open}
        aria-controls={popover.open ? popover.contentId : undefined}
        data-open={popover.open || undefined}
        disabled={disabled}
        onClick={popover.toggle}
      >
        <span className="mll-qf__vb-text">{valueText(field, value as DateValue | null)}</span>
        <span className="mll-qf__vb-caret" aria-hidden="true">
          ▾
        </span>
      </button>
      {popover.popup}
    </>
  );
}

export type DateFormRowValue = LibraryQuery["added"];
