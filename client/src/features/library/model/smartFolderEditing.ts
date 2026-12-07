// スマートフォルダーの編集の純粋な部分（ADR-0040「既定のスマートフォルダー」「条件の編集」）。
// 並べ替え・条件の表示・グループ分けの選択肢・複製と追加の下書きを持つ。

import {
  EMPTY_CONDITION,
  defaultGroupSort,
  definitionOf,
  SMART_FOLDER_TEMPLATES,
  isPredicate,
  rootChildren,
  type Condition,
  type GroupBy,
  type Predicate,
  type SmartFolder,
  type SmartFolderPatch,
  type SmartFolderTemplate,
  type SmartFolderWrite,
  type TagPrefix,
} from "@mimimilli/shared";
import { buildGroupByRows } from "../../../entities/library/smartFolderDefinitions";
import { groupByKey, type GroupByKey } from "../../../entities/smart-folder/groupByKey";

// ── 保存 ─────────────────────────────────────────────────────

/** 保存済みの行から変わった列だけ */
export function changedColumns(folder: SmartFolder, data: SmartFolderWrite): SmartFolderPatch {
  const change: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    if (JSON.stringify(value) !== JSON.stringify(folder[key as keyof SmartFolder])) {
      change[key] = value;
    }
  }
  return change;
}

// ── 並べ替え ─────────────────────────────────────────────────

export type ReorderOperation = "reorder-before" | "reorder-after";

/** source を target の前後へ動かした全件の ID 列。動かせないときは null */
export function reorderIds(
  ids: readonly string[],
  sourceId: string,
  targetId: string,
  operation: ReorderOperation,
): string[] | null {
  if (sourceId === targetId || !ids.includes(sourceId) || !ids.includes(targetId)) return null;
  const rest = ids.filter((id) => id !== sourceId);
  const targetIndex = rest.indexOf(targetId);
  const next = [...rest];
  next.splice(operation === "reorder-before" ? targetIndex : targetIndex + 1, 0, sourceId);
  return next.every((id, index) => id === ids[index]) ? null : next;
}

/** 並べ替えの結果をキャッシュの一覧へ先に反映する（位置は添字に振り直す） */
export function applyOrder(folders: readonly SmartFolder[], ids: readonly string[]): SmartFolder[] {
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  return ids.flatMap((id, position) => {
    const folder = byId.get(id);
    return folder ? [{ ...folder, position }] : [];
  });
}

// ── 条件の表示 ───────────────────────────────────────────────

function durationText(sec: number): string {
  return sec % 60 === 0 ? `${sec / 60}分` : `${sec}秒`;
}

function dayOpText(predicate: { op: "within" | "before"; days: number }): string {
  return `${predicate.days}日${predicate.op === "within" ? "以内" : "より前"}`;
}

function rangeText(range: { from?: string; to?: string }): string {
  return `${range.from ?? ""}〜${range.to ?? ""}`;
}

function predicateText(predicate: Predicate, negated: boolean): string {
  switch (predicate.type) {
    case "tag":
      return `${predicate.tag} を${negated ? "含まない" : "含む"}`;
    case "tagUnder":
      return `${predicate.path}/ のタグが${negated ? "ない" : "ある"}`;
    case "duration": {
      const bound = `${durationText(predicate.sec)}${predicate.op === "gte" ? "以上" : "以下"}`;
      return negated ? `${bound}ではない` : bound;
    }
    case "bookmarked":
      return negated ? "お気に入りでない" : "お気に入り";
    case "played":
      if (!("op" in predicate)) return negated ? "再生したことがない" : "再生したことがある";
      return `${dayOpText(predicate)}に再生${negated ? "していない" : ""}`;
    case "playedRange":
      return `${rangeText(predicate)}に再生${negated ? "していない" : ""}`;
    case "added":
      return `${dayOpText(predicate)}に追加${negated ? "していない" : ""}`;
    case "addedRange":
      return `${rangeText(predicate)}に追加${negated ? "していない" : ""}`;
    case "addedYear":
      return `${predicate.year}年に追加${negated ? "していない" : ""}`;
    case "hasError":
      return negated ? "エラーなし" : "エラーあり";
    case "text":
      return `「${predicate.q}」を${negated ? "含まない" : "含む"}`;
  }
}

function orText(children: readonly Condition[]): string {
  return children
    .map((child) => (isPredicate(child) ? predicateText(child, false) : "…"))
    .join(" または ");
}

/** ルート直下の子1つを人が読める1行にする。まとまり（or・not(or)）はまとまり単位 */
export function conditionRowText(child: Condition): string {
  if (isPredicate(child)) return predicateText(child, false);
  if (child.type === "or") return orText(child.children);
  if (child.type === "not") {
    const inner = child.child;
    if (isPredicate(inner)) return predicateText(inner, true);
    if (inner.type === "or") {
      return `どれでもない: ${inner.children
        .map((c) => (isPredicate(c) ? predicateText(c, false) : "…"))
        .join("、")}`;
    }
  }
  return "…";
}

/** ルート直下の子を1つ外した条件。まとまりはまとまりごと外れる */
export function withoutRootChild(condition: Condition, index: number): Condition {
  return { type: "and", children: rootChildren(condition).filter((_, i) => i !== index) };
}

// ── グループ分け ─────────────────────────────────────────────

interface GroupByOption {
  key: GroupByKey;
  label: string;
}

/** 選べるのは、定義済みの prefix 全部・タグ・追加年（ラベルは getGroupByLabel）。今のグループ分けが定義に無ければ足す */
export function groupByOptions(
  tagPrefixes: readonly TagPrefix[],
  current: GroupBy | null,
): GroupByOption[] {
  const rows = buildGroupByRows(tagPrefixes, current);
  return rows.map((row) => ({ key: groupByKey(row.groupBy), label: row.name }));
}

// ── 既定から追加・複製・グループ分けの追加 ─────────────────────

/** 今ない固定 ID のテンプレート（消した既定も含む）。テンプレートの順 */
export function missingTemplates(folders: readonly SmartFolder[]): SmartFolderTemplate[] {
  const present = new Set(folders.map((folder) => folder.id));
  return SMART_FOLDER_TEMPLATES.filter((template) => !present.has(template.id));
}

/** グループ分けを変えた下書き。値の並びは、ダイアログを開いたときのグループ分けに戻したなら開いたときの値、
 *  別のグループ分けならそのグループ分けの初期値にする */
export function withGroupBy(
  draft: SmartFolderWrite,
  groupBy: GroupBy | null,
  initial: Pick<SmartFolderWrite, "groupBy" | "groupSort">,
): SmartFolderWrite {
  if (groupBy === null) return { ...draft, groupBy, groupSort: null };
  const restored = initial.groupBy !== null && groupByKey(initial.groupBy) === groupByKey(groupBy);
  return { ...draft, groupBy, groupSort: restored ? initial.groupSort : defaultGroupSort(groupBy) };
}

/** 絞り込みの無い複製の下書き。元の定義と既定の並び（継承ならそのまま継承）を写す */
export function duplicateDraft(folder: SmartFolder): SmartFolderWrite {
  return { ...definitionOf(folder), name: `${folder.name}（コピー）` };
}

/** 条件なしのグループ分けのスマートフォルダーの下書き */
export function groupDraft(groupBy: GroupBy): SmartFolderWrite {
  return {
    name: "",
    condition: EMPTY_CONDITION,
    sort: null,
    groupBy,
    groupSort: defaultGroupSort(groupBy),
  };
}

export type SmartFolderDialogTarget =
  | { kind: "edit"; folder: SmartFolder }
  | { kind: "duplicate"; folder: SmartFolder }
  | { kind: "save"; draft: SmartFolderWrite }
  | { kind: "group" };
