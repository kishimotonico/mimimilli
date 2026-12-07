import { useRef, useState } from "react";
import { EMPTY_QUERY, MIN_YEAR, tryNormalizeQuery } from "@mimimilli/shared";
import AppSelect from "../../../../shared/ui/AppSelect";
import ChoiceList from "../../../../shared/ui/ChoiceList";
import { QUERY_FIELD_UI } from "../../queryFields";
import { formatDateInput } from "../../dateInput";
import { onEnterCommit } from "./keys";
import { useFlush } from "./useFlush";
import DateField from "./DateField";
import {
  candidateOf,
  dateRowsOf,
  EMPTY_DRAFTS,
  isPlainRow,
  rowOfValue,
  withValueDrafts,
  type DateDrafts,
  type DateField as DateFieldName,
  type DateRowId,
  type DateValue,
} from "./dateChoices";
import type { ApplyResult } from "./types";

export interface DateChoiceListProps {
  field: DateFieldName;
  /** 今効いている値。無ければ何も選ばれていない */
  value: DateValue | null;
  /** 最近使った値（無ければ行ごと出さない） */
  recent: readonly DateValue[];
  /** 値を効かせる。null で外す。選ばれた行の丸をもう一度押すと null が来る */
  apply: (next: DateValue | null) => ApplyResult;
  /** Enter で効かせたあと（ポップオーバーを閉じるなど） */
  onCommitted?: () => void;
  /** 閉じるときに、打ちかけの選ばれた行を効かせる関数の登録（解除は null） */
  onFlush?: (flush: (() => void) | null) => void;
}

const NO_FLUSH = () => {};
const DAY_LABELS: Record<"within" | "before", string> = { within: "日以内", before: "日より前" };

function yearsFrom(now: Date, current: string): string[] {
  const years: string[] = [];
  for (let year = now.getFullYear(); year >= MIN_YEAR; year--) years.push(String(year));
  return current !== "" && !years.includes(current) ? [current, ...years] : years;
}

/**
 * 日付の選択肢。縦の選択肢で、1行が1つの値（`[7] 日以内`・`[年 ▾] 年`・`[日付] 〜 [日付]`・あり・なし）。
 * 丸を押すか行の入力にフォーカスを移すとその行が選ばれ、選ばれた丸をもう一度押すと外れる。選ばれていない行の入力は薄くして値を残す。
 * 空のまま選んだ行は効かない。入力は Enter・フォーカスが外れたときに効かせ、選択（丸・年・カレンダー・最近使った値）は押したときに効かせる。
 */
export default function DateChoiceList({
  field,
  value,
  recent,
  apply,
  onCommitted,
  onFlush,
}: DateChoiceListProps) {
  const [drafts, setDrafts] = useState<DateDrafts>(() => withValueDrafts(EMPTY_DRAFTS, value));
  const draftsRef = useRef(drafts);
  draftsRef.current = drafts;
  /** 選んだが、まだ値が入っていない行 */
  const [armed, setArmed] = useState<DateRowId | null>(null);
  const [invalid, setInvalid] = useState<ReadonlySet<DateRowId>>(new Set());
  const selected = armed ?? (value === null ? null : rowOfValue(value));
  const selectedRef = useRef(selected);
  selectedRef.current = selected;

  const markInvalid = (row: DateRowId, on: boolean) =>
    setInvalid((current) => {
      if (current.has(row) === on) return current;
      const next = new Set(current);
      if (on) next.add(row);
      else next.delete(row);
      return next;
    });

  /** 選ばれている行の下書きが通らないとき、打っている途中でも枠を --danger にする（効かせはしない）。値の規則は shared の欄の検証に任せる */
  const isInvalid = (row: DateRowId): boolean => {
    if (invalid.has(row)) return true;
    if (row !== selected) return false;
    const candidate = candidateOf(row, drafts);
    if (candidate.state === "invalid") return true;
    return (
      candidate.state === "ok" &&
      !tryNormalizeQuery({ ...EMPTY_QUERY, [field]: candidate.value as never }).ok
    );
  };

  const updateDrafts = (patch: Partial<DateDrafts>): DateDrafts => {
    const next = { ...draftsRef.current, ...patch };
    draftsRef.current = next;
    setDrafts(next);
    return next;
  };

  /** 行の下書きを効かせる。空は選ぶだけ、読めない・通らないときは枠を --danger にして効かせない */
  const applyRow = (row: DateRowId, from: DateDrafts = draftsRef.current): boolean => {
    const candidate = candidateOf(row, from);
    if (candidate.state === "empty") {
      setArmed(row);
      markInvalid(row, false);
      return false;
    }
    if (candidate.state === "invalid") {
      setArmed(row);
      markInvalid(row, true);
      return false;
    }
    const result = apply(candidate.value);
    if (!result.ok) {
      setArmed(row);
      markInvalid(row, true);
      return false;
    }
    setArmed(null);
    markInvalid(row, false);
    return true;
  };

  const select = (row: DateRowId) => {
    if (selectedRef.current === row) return;
    applyRow(row);
  };

  const toggle = (row: DateRowId) => {
    if (selectedRef.current === row) {
      setArmed(null);
      markInvalid(row, false);
      apply(null);
      return;
    }
    applyRow(row);
  };

  /** 入力の確定（Enter・フォーカスが外れた）。選ばれた行だけ効かせる */
  const commit = (row: DateRowId): boolean => (selectedRef.current === row ? applyRow(row) : false);

  const commitSelected = () => {
    const row = selectedRef.current;
    if (row !== null && !isPlainRow(row)) applyRow(row);
  };
  useFlush(onFlush ?? NO_FLUSH, commitSelected);

  const inputKeys = (row: DateRowId) =>
    onEnterCommit(() => {
      if (commit(row)) onCommitted?.();
    });

  const dayInput = (row: "within" | "before") => (
    <>
      <input
        type="text"
        inputMode="numeric"
        autoComplete="off"
        className="mll-ce__input is-num"
        data-choice-input
        aria-label={`${DAY_LABELS[row]}の日数`}
        aria-invalid={isInvalid(row) || undefined}
        value={drafts[row]}
        onChange={(event) => {
          updateDrafts({ [row]: event.target.value });
          markInvalid(row, false);
        }}
        onKeyDown={inputKeys(row)}
        onBlur={() => commit(row)}
      />
      <span>{DAY_LABELS[row]}</span>
    </>
  );

  const yearOptions = yearsFrom(new Date(), drafts.year).map((year) => ({
    value: year,
    label: year,
  }));
  const rangeInvalid = isInvalid("range");
  const rows = dateRowsOf(field).map((row) => {
    switch (row) {
      case "within":
      case "before":
        return {
          id: row,
          label: DAY_LABELS[row],
          children: dayInput(row),
        };
      case "year":
        return {
          id: row,
          label: "年",
          children: (
            <>
              <AppSelect
                label="年"
                hideLabel
                size="inline"
                triggerClassName="mll-ce__input"
                triggerData={{ "data-choice-input": true }}
                placeholder="年"
                value={drafts.year}
                invalid={isInvalid("year")}
                options={yearOptions}
                onChange={(year) => applyRow("year", updateDrafts({ year }))}
              />
              <span>年</span>
            </>
          ),
        };
      case "range":
        return {
          id: row,
          label: "日付の範囲",
          children: (
            <>
              <DateField
                text={drafts.from}
                label="始めの日付"
                invalid={rangeInvalid}
                onTextChange={(text) => {
                  updateDrafts({ from: text });
                  markInvalid("range", false);
                }}
                onKeyDown={inputKeys("range")}
                onBlur={() => commit("range")}
                onPick={(iso) =>
                  applyRow("range", updateDrafts({ from: formatDateInput(iso as never) }))
                }
              />
              <span>〜</span>
              <DateField
                text={drafts.to}
                label="終わりの日付"
                invalid={rangeInvalid}
                onTextChange={(text) => {
                  updateDrafts({ to: text });
                  markInvalid("range", false);
                }}
                onKeyDown={inputKeys("range")}
                onBlur={() => commit("range")}
                onPick={(iso) =>
                  applyRow("range", updateDrafts({ to: formatDateInput(iso as never) }))
                }
              />
            </>
          ),
        };
      case "exists":
        return {
          id: row,
          label: "再生したことがある",
          children: "再生したことがある",
          bodyToggles: true,
        };
      case "missing":
        return {
          id: row,
          label: "再生したことがない",
          children: "再生したことがない",
          bodyToggles: true,
        };
    }
  });

  return (
    <div className="mll-ce">
      <ChoiceList
        aria-label={QUERY_FIELD_UI[field].label}
        rows={rows.map((row) => ({ ...row, selected: selected === row.id }))}
        onToggle={(id) => toggle(id as DateRowId)}
        onFocusRow={(id) => select(id as DateRowId)}
      />
      {recent.length > 0 && (
        <div className="mll-ce__recent">
          最近
          {recent.map((item) => (
            <button
              key={JSON.stringify(item)}
              type="button"
              className="mll-ce__recent-item"
              onClick={() => {
                updateDrafts(withValueDrafts(EMPTY_DRAFTS, item));
                setArmed(null);
                markInvalid(rowOfValue(item), false);
                apply(item);
              }}
            >
              {recentText(field, item)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function recentText(field: DateFieldName, value: DateValue): string {
  const segments = QUERY_FIELD_UI[field].chipSegments(value as never);
  return segments
    .filter((segment) => segment.kind !== "label")
    .map((segment) => segment.text)
    .join("")
    .trim();
}
