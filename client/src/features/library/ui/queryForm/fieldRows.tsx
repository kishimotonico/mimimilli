import { useEffect, useState } from "react";
import { formatKeyword, parseKeyword, type LibraryQuery } from "@mimimilli/shared";
import { isDurationDraftValid } from "../../../../entities/library/ui/chipEditors/durationDraft";
import { onEnterCommit } from "../../../../entities/library/ui/chipEditors/keys";
import { parseIntegerInput } from "../../../../entities/library/numberInput";
import { QUERY_FIELD_UI } from "../../../../entities/library/queryFields";
import ToggleGroup from "../../../../shared/ui/ToggleGroup";
import DateFormRow from "./DateFormRow";
import type { FormRowProps } from "./types";

/** キーワード: 語の入力（空白区切りで AND、- の付いた語は除外）。Enter・フォーカスが外れたときに下書きへ書く。空なら欄を外す */
export function KeywordFormRow({
  value,
  onChange,
  disabled,
  onValidityChange,
}: FormRowProps<"keyword">) {
  const [text, setText] = useState(() => (value === null ? "" : formatKeyword(value)));
  const [rejected, setRejected] = useState(false);
  const valueText = value === null ? "" : formatKeyword(value);
  // 外から値が変わったとき（× で外した）は、入力を合わせる
  useEffect(() => {
    setText(valueText);
    setRejected(false);
  }, [valueText]);
  useEffect(() => onValidityChange(!rejected), [rejected, onValidityChange]);

  const commit = () => {
    const terms = parseKeyword(text);
    const result = onChange(terms.length === 0 ? null : terms);
    setRejected(!result.ok);
  };
  return (
    <input
      type="text"
      autoComplete="off"
      className="mll-ce__input is-wide"
      aria-label="キーワード"
      aria-invalid={rejected || undefined}
      placeholder="語を入れる"
      disabled={disabled}
      value={text}
      onChange={(event) => {
        setText(event.target.value);
        setRejected(false);
      }}
      onKeyDown={onEnterCommit(commit)}
      onBlur={commit}
    />
  );
}

/** 長さ: `[下限] 〜 [上限] 分`（140px の1つの枠）。片方だけなら以上・以下。Enter・フォーカスが外れたときに下書きへ書く */
export function DurationFormRow({
  value,
  onChange,
  disabled,
  onValidityChange,
}: FormRowProps<"duration">) {
  const [min, setMin] = useState(value?.minMin == null ? "" : String(value.minMin));
  const [max, setMax] = useState(value?.maxMin == null ? "" : String(value.maxMin));
  const [rejected, setRejected] = useState(false);
  const minText = value?.minMin == null ? "" : String(value.minMin);
  const maxText = value?.maxMin == null ? "" : String(value.maxMin);
  useEffect(() => {
    setMin(minText);
    setMax(maxText);
    setRejected(false);
  }, [minText, maxText]);
  // 打っている途中でも、下書きが通らなければ枠を --danger にする（下書きへは書かない）
  const invalid = rejected || !isDurationDraftValid(min, max);
  useEffect(() => onValidityChange(!invalid), [invalid, onValidityChange]);

  const commit = () => {
    const minMin = parseIntegerInput(min);
    const maxMin = parseIntegerInput(max);
    if (minMin === "invalid" || maxMin === "invalid") return;
    if (minMin === null && maxMin === null) {
      if (value !== null) onChange(null);
      return;
    }
    setRejected(!onChange({ minMin, maxMin }).ok);
  };
  const input = (label: string, text: string, set: (text: string) => void) => (
    <input
      type="text"
      inputMode="numeric"
      autoComplete="off"
      aria-label={label}
      aria-invalid={invalid || undefined}
      placeholder={label}
      disabled={disabled}
      value={text}
      onChange={(event) => {
        set(event.target.value);
        setRejected(false);
      }}
      onKeyDown={onEnterCommit(commit)}
      onBlur={commit}
    />
  );
  return (
    <div className="mll-qf__len" data-invalid={invalid || undefined}>
      {input("下限", min, setMin)}
      <span>〜</span>
      {input("上限", max, setMax)}
      <span>分</span>
    </div>
  );
}

const FLAG_OPTIONS = [
  { value: "yes", label: "あり" },
  { value: "no", label: "なし" },
] as const;

/** お気に入り・エラー: 「あり」「なし」をつないだ2つのボタン。選んだものをもう一度押すと外れる */
function FlagFormRow<K extends "bookmarked" | "error">({
  field,
  value,
  onChange,
  disabled,
}: FormRowProps<K> & { field: K }) {
  const current = value === null ? null : value ? "yes" : "no";
  return (
    <ToggleGroup
      aria-label={QUERY_FIELD_UI[field].label}
      options={FLAG_OPTIONS}
      value={current}
      disabled={disabled}
      onChange={(next) => onChange((next === null ? null : next === "yes") as LibraryQuery[K])}
    />
  );
}

export const BookmarkedFormRow = (props: FormRowProps<"bookmarked">) => (
  <FlagFormRow field="bookmarked" {...props} />
);
export const ErrorFormRow = (props: FormRowProps<"error">) => (
  <FlagFormRow field="error" {...props} />
);
export const AddedFormRow = (props: FormRowProps<"added">) => (
  <DateFormRow field="added" {...props} />
);
export const LastPlayedFormRow = (props: FormRowProps<"lastPlayed">) => (
  <DateFormRow field="lastPlayed" {...props} />
);

/** そのほか（条件式）: 読み取り。外すのは行の右の × */
export function ExtraFormRow({ value }: FormRowProps<"extra">) {
  const text = value === null ? "" : QUERY_FIELD_UI.extra.chipText(value);
  return (
    <span className="mll-qf__extra" title={text}>
      <span className="mll-chip__dim">条件式</span> {text}
    </span>
  );
}
