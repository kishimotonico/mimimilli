// 日付の選択肢（追加日・最終再生）の行と下書き。画面から切り離した純粋関数。
import type { LibraryQuery } from "@mimimilli/shared";
import { formatDateInput, parseDateInput } from "../../dateInput";
import { parseIntegerInput } from "../../numberInput";

export type DateValue = NonNullable<LibraryQuery["added"] | LibraryQuery["lastPlayed"]>;
export type DateField = "added" | "lastPlayed";
export type DateRowId = "within" | "before" | "year" | "range" | "exists" | "missing";

/** 行の並び。相対の期間 → 年（追加日）→ 日付の範囲 → あり・なし（最終再生） */
export function dateRowsOf(field: DateField): DateRowId[] {
  return field === "added"
    ? ["within", "before", "year", "range"]
    : ["within", "before", "range", "exists", "missing"];
}

export function rowOfValue(value: DateValue): DateRowId {
  return value.kind;
}

/** 入力を持たない行（押すとそのまま効く） */
export function isPlainRow(row: DateRowId): row is "exists" | "missing" {
  return row === "exists" || row === "missing";
}

/** 行ごとの入力の下書き。選ばれていない行の値も残す */
export interface DateDrafts {
  within: string;
  before: string;
  year: string;
  from: string;
  to: string;
}

export const EMPTY_DRAFTS: DateDrafts = { within: "", before: "", year: "", from: "", to: "" };

/** 値を、その行の下書きに写す。ほかの行の下書きは変えない */
export function withValueDrafts(drafts: DateDrafts, value: DateValue | null): DateDrafts {
  if (value === null) return drafts;
  switch (value.kind) {
    case "within":
      return { ...drafts, within: String(value.days) };
    case "before":
      return { ...drafts, before: String(value.days) };
    case "year":
      return { ...drafts, year: value.year };
    case "range":
      return {
        ...drafts,
        from: value.from === null ? "" : formatDateInput(value.from),
        to: value.to === null ? "" : formatDateInput(value.to),
      };
    default:
      return drafts;
  }
}

/** 下書きから作る値。空（効かない）・読めない・値の3つ。範囲の検証（始め ≤ 終わり、日数の範囲）は shared の欄のスキーマに任せる */
export type Candidate =
  | { state: "empty" }
  | { state: "invalid" }
  | { state: "ok"; value: DateValue };

export function candidateOf(row: DateRowId, drafts: DateDrafts): Candidate {
  switch (row) {
    case "within":
    case "before": {
      const days = parseIntegerInput(drafts[row]);
      if (days === null) return { state: "empty" };
      return days === "invalid"
        ? { state: "invalid" }
        : { state: "ok", value: { kind: row, days } };
    }
    case "year":
      return drafts.year === ""
        ? { state: "empty" }
        : { state: "ok", value: { kind: "year", year: drafts.year } };
    case "range": {
      if (drafts.from.trim() === "" && drafts.to.trim() === "") return { state: "empty" };
      const from = drafts.from.trim() === "" ? null : parseDateInput(drafts.from);
      const to = drafts.to.trim() === "" ? null : parseDateInput(drafts.to);
      if (
        (drafts.from.trim() !== "" && from === null) ||
        (drafts.to.trim() !== "" && to === null)
      ) {
        return { state: "invalid" };
      }
      return { state: "ok", value: { kind: "range", from, to } };
    }
    default:
      return { state: "ok", value: { kind: row } };
  }
}
