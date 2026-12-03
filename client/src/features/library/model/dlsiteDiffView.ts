import type {
  DlsiteApplySelectionInput,
  DlsiteCoverChange,
  DlsiteUnavailableReason,
  DlsiteValueChange,
  DlsiteWorkDiff,
} from "@mimimilli/shared";

const UNAVAILABLE_REASON_LABEL: Record<DlsiteUnavailableReason, string> = {
  no_title: "DLsiteにタイトルがありません",
  no_url: "DLsiteにURLがありません",
  no_cover: "DLsiteに画像がありません",
  cover_not_cached: "画像を取得できていません",
};

export type DlsiteDiffField = "title" | "url" | "cover";

/** 変更する項目。before が現在値、after が反映後の値（カバーは画像で見せるため文字を持たない） */
export interface DlsiteChangeRow {
  field: DlsiteDiffField;
  label: string;
  before: string;
  after: string | null;
}

/** 変更なしの項目。同一か、DLsite側に値が無く適用できない（対象外） */
export interface DlsiteFixedRow {
  field: DlsiteDiffField;
  label: string;
  value: string;
  state: "same" | "unavailable";
  reason: string | null;
}

export interface DlsiteDiffView {
  changes: DlsiteChangeRow[];
  fixed: DlsiteFixedRow[];
}

const NOT_SET = "未設定";

function valueRow(
  field: DlsiteDiffField,
  label: string,
  change: DlsiteValueChange,
): DlsiteChangeRow | DlsiteFixedRow {
  switch (change.kind) {
    case "fill":
      return { field, label, before: NOT_SET, after: change.next };
    case "replace":
      return { field, label, before: change.current, after: change.next };
    case "unchanged":
      return { field, label, value: change.current, state: "same", reason: null };
    case "unavailable":
      return {
        field,
        label,
        value: change.current ?? NOT_SET,
        state: "unavailable",
        reason: UNAVAILABLE_REASON_LABEL[change.reason],
      };
  }
}

function coverRow(change: DlsiteCoverChange, hasCover: boolean): DlsiteChangeRow | DlsiteFixedRow {
  const current = hasCover ? "設定済み" : NOT_SET;
  if (change.kind === "unavailable") {
    return {
      field: "cover",
      label: "カバー",
      value: current,
      state: "unavailable",
      reason: UNAVAILABLE_REASON_LABEL[change.reason],
    };
  }
  return { field: "cover", label: "カバー", before: current, after: null };
}

export function buildDlsiteDiffView(diff: DlsiteWorkDiff, hasCover: boolean): DlsiteDiffView {
  const rows = [
    valueRow("title", "タイトル", diff.title),
    valueRow("url", "URL", diff.url),
    coverRow(diff.cover, hasCover),
  ];
  const changes: DlsiteChangeRow[] = [];
  const fixed: DlsiteFixedRow[] = [];
  for (const row of rows) {
    if ("before" in row) changes.push(row);
    else fixed.push(row);
  }
  return { changes, fixed };
}

/** 「N 件を選択」の N。変更の行で選んだ数とタグの数 */
export function countDlsiteSelection(
  view: DlsiteDiffView,
  selection: DlsiteApplySelectionInput,
): number {
  return view.changes.filter((row) => selection[row.field]).length + selection.tags.length;
}
