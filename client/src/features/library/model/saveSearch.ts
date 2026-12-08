// 今の絞り込みの保存（ADR-0041「ソートメニューと保存の操作」・ADR-0040「条件の編集」）。
// 保存する検索条件は、今の検索条件に選んだ値を足して normalizeQuery に通す（サーバーの評価と同じ規則）。

import {
  ALL_SMART_FOLDER_ID,
  EMPTY_QUERY,
  extraParts,
  groupPredicate,
  parseTag,
  sameQuery,
  tryNormalizeQuery,
  type LibraryQuery,
  type NormalizeQueryResult,
  type SmartFolderPatch,
  type SmartFolderWrite,
} from "@mimimilli/shared";
import { changedQuery } from "../../../entities/library/model/queryEdits";
import { queryChips, type QueryChip } from "../../../entities/library/queryChips";
import type { ResolvedLibraryView, WorksView } from "../../../entities/library/resolveLibraryView";
import { type SmartFolderDialogTarget } from "./smartFolderEditing";

/** バーの右端に出す保存の操作。reset は条件とこのページのソートを保存どおりに戻す。save は「検索を保存」、saveAs は「別名で保存」 */
export type SaveOp = "reset" | "overwrite" | "save" | "saveAs";

/** 上書きの対象にできるスマートフォルダー（条件を変えられる「すべて」以外で、グループ分けを持たない） */
export function isOverwritable(view: WorksView): boolean {
  return view.groupBy === null && view.folder.id !== ALL_SMART_FOLDER_ID;
}

function groupOf(view: ResolvedLibraryView): string | null {
  return view.kind === "works" ? view.group : null;
}

/** 保存の下書きを作れる操作（検索を保存・別名で保存）が出ているか。サイドバーの「今の検索を保存」が使う */
export function canSaveSearch(view: ResolvedLibraryView): boolean {
  return saveOps(view).some((op) => op === "save" || op === "saveAs");
}

/**
 * バーの右端に出す保存の操作を、表示順で返す。出すかどうかは検索条件だけで決める（ソートだけを変えたときは出さない）。
 * 「すべて」は保存の条件が空なので「戻す」は出さず、条件を足したときの「検索を保存」だけ。保存系は、保存する条件を組めるときだけ出す。
 */
export function saveOps(view: ResolvedLibraryView): SaveOp[] {
  const group = groupOf(view);
  const isAll = view.folder.id === ALL_SMART_FOLDER_ID;
  const reset: SaveOp[] = view.modified && !(isAll && view.kind === "works") ? ["reset"] : [];
  let saves: SaveOp[] = [];
  if (group !== null) saves = ["save"];
  else if (view.kind === "value-list") saves = view.modified ? ["saveAs"] : [];
  else if (view.modified) {
    saves = isAll
      ? ["save"]
      : sameQuery(view.query, EMPTY_QUERY)
        ? ["saveAs"]
        : ["overwrite", "saveAs"];
  }
  return [...reset, ...(savedQueryOf(view).ok ? saves : [])];
}

/** 保存する検索条件。選んだ値は extra に足し、normalizeQuery が欄へ寄せる。組めないときは理由つきで失敗する */
export function savedQueryOf(view: ResolvedLibraryView): NormalizeQueryResult {
  const group = groupOf(view);
  if (group === null || view.groupBy === null) return tryNormalizeQuery(view.query);
  const predicate = groupPredicate(view.groupBy, group);
  const parts = extraParts(view.query.extra);
  return tryNormalizeQuery({
    ...view.query,
    extra: { type: "and", children: [...parts, predicate] },
  });
}

function requireSavedQuery(view: ResolvedLibraryView): LibraryQuery {
  const result = savedQueryOf(view);
  if (!result.ok) throw new Error(result.message);
  return result.query;
}

/** 名前に入れる、チップの値（頭の「種類:」は除く。あり・なしだけの値は頭とつなげる）。含むのタグは prefix を除いた名前、NOT のタグは「〇〇以外」 */
function chipValueText(chip: QueryChip, query: LibraryQuery): string {
  if (chip.field === "tags") {
    const term = query.tags[chip.side][chip.index]!;
    const text = term.kind === "tag" ? parseTag(term.tag).value : `${term.path}/*`;
    return chip.side === "none" ? `${text}以外` : text;
  }
  const value = chip.segments
    .filter((segment) => segment.kind !== "label")
    .map((segment) => segment.text)
    .join("")
    .trim();
  // 「あり」「なし」だけでは意味が通らないので、頭（コロンなし）とつなげる（「お気に入りあり」）
  if (value === "あり" || value === "なし") {
    const label = chip.segments.find((segment) => segment.kind === "label")?.text ?? "";
    return `${label.replace(/[:：]\s*$/, "")}${value}`;
  }
  return value;
}

/** 名前の初期値。「元の名前・変えたチップの値」、値を選んでいれば「値・変えたチップの値」、「すべて」からはチップの値だけ。
 *  条件式は入れない。チップの値が無いときは、値を選んでいればその値、「すべて」なら空（名前は入力してもらう）、それ以外は「〇〇（コピー）」 */
export function defaultName(view: ResolvedLibraryView): string {
  const group = groupOf(view);
  const isAll = view.folder.id === ALL_SMART_FOLDER_ID;
  // 条件式は名前に入れない。欄が埋まっていて extra に残っていた項が、変えた欄へ寄って名前に出ないよう、extra を外して比べる
  const changed = changedQuery(
    { ...view.folder.query, extra: null },
    { ...view.query, extra: null },
  );
  const values = queryChips(changed)
    .filter((chip) => chip.field !== "extra")
    .map((chip) => chipValueText(chip, changed))
    .filter((text) => text !== "");
  if (values.length === 0) return group ?? (isAll ? "" : `${view.folder.name}（コピー）`);
  const base = group ?? (isAll ? null : view.folder.name);
  return [...(base === null ? [] : [base]), ...values].join("・");
}

/** 「検索を保存」「別名で保存」の下書き。グループの値を選んでいれば条件に入るのでグループ分けは外し、
 *  選んでいなければ（値一覧で絞り込んだとき）グループ分けと値の並びを保つ。値の並びは、今の並びを
 *  変えていればその並び、変えていなければ元の値の並び。既定の並びは、変えていなければ元の既定の並び（固定も）を写し、
 *  変えていればその並び（固定なし）。
 */
export function saveSearchDraft(view: ResolvedLibraryView): SmartFolderWrite {
  const { folder } = view;
  const keepsGrouping = groupOf(view) === null;
  const groupSortDeviates = view.kind === "value-list" && view.groupSortDeviates;
  return {
    name: defaultName(view),
    query: requireSavedQuery(view),
    sort:
      view.kind === "works" && view.sortDeviates ? { id: view.sort, fixed: false } : folder.sort,
    groupBy: keepsGrouping ? folder.groupBy : null,
    groupSort: keepsGrouping ? (groupSortDeviates ? view.groupSort : folder.groupSort) : null,
  };
}

/** 上書きでソートも送るか。このページで既定と違うソートを選んでいるとき（固定のビューでは選べないので sortDeviates が偽） */
function overwritesSort(view: WorksView): boolean {
  return view.sortDeviates;
}

/** 「上書き」で更新する項目。条件と、このページで選んだソート（固定のビューでは送らない）。
 *  名前・グループ分け・値の並びは送らない */
export function overwriteChange(view: WorksView): SmartFolderPatch {
  return {
    query: requireSavedQuery(view),
    ...(overwritesSort(view) ? { sort: { id: view.sort, fixed: false } } : {}),
  };
}

/** 「元に戻す」で戻す項目。上書きが更新した検索条件と（送ったときは）ソートを上書き前の値にする */
export function overwriteUndoChange(view: WorksView): SmartFolderPatch {
  return {
    query: view.folder.query,
    ...(overwritesSort(view) ? { sort: view.folder.sort } : {}),
  };
}

export function saveDialogTarget(view: ResolvedLibraryView): SmartFolderDialogTarget {
  return { kind: "save", draft: saveSearchDraft(view) };
}
