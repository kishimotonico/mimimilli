// 条件の木（ADR-0040・ADR-0049）。評価の内部表現と、検索条件の extra の中身。
// 検証と正規化は extraCondition.ts、評価（createMatcher / compileCondition）は server 側の責務でここには置かない。
import { z } from "zod";
import type { IsoDate } from "./dateValue.ts";
import type { TagPath } from "./tagNormalize.ts";

/** 「N日以内」は基準時刻の N×24 時間前以降、「N日より前」はその前 */
export type DayOp = "within" | "before";

export type Condition =
  | { type: "and"; children: Condition[] }
  | { type: "or"; children: Condition[] }
  | { type: "not"; child: Condition }
  | { type: "tag"; tag: string }
  | { type: "tagUnder"; path: TagPath }
  | { type: "duration"; op: "gte" | "lte"; sec: number }
  | { type: "bookmarked" }
  | { type: "played" }
  | { type: "played"; op: DayOp; days: number }
  | { type: "playedRange"; from?: IsoDate; to?: IsoDate }
  | { type: "added"; op: DayOp; days: number }
  | { type: "addedRange"; from?: IsoDate; to?: IsoDate }
  | { type: "addedYear"; year: string }
  | { type: "hasError" }
  | { type: "text"; q: string };

export type PredicateType = Exclude<Condition["type"], "and" | "or" | "not">;
export type Predicate = Extract<Condition, { type: PredicateType }>;

const PREDICATE_TYPES: ReadonlySet<string> = new Set<PredicateType>([
  "tag",
  "tagUnder",
  "duration",
  "bookmarked",
  "played",
  "playedRange",
  "added",
  "addedRange",
  "addedYear",
  "hasError",
  "text",
]);

export function isPredicate(condition: Condition): condition is Predicate {
  return PREDICATE_TYPES.has(condition.type);
}

/** prefix の正規形（trim・小文字化。スラッシュを含まない） */
export const prefixSchema = z
  .string()
  .trim()
  .min(1)
  .transform((s) => s.toLowerCase())
  .refine((s) => !s.includes("/"), { message: "prefix にスラッシュは使えません" });

/** 構造の一致判定用キー。オブジェクトのキー順を無視する */
export function conditionKey(condition: Condition): string {
  return JSON.stringify(sortKeys(condition));
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, v]) => v !== undefined)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, v]) => [k, sortKeys(v)]),
    );
  }
  return value;
}

/** 1つの and・or の子の上限。SQL は子を平坦につなぐので、SQLite の式の深さの上限に届く木を保存させない */
export const MAX_CONDITION_CHILDREN = 100;

export const EMPTY_CONDITION: Condition = { type: "and", children: [] };

// ── 条件の形の判定（正規化済みの木が前提） ─────────────────────

export function rootChildren(condition: Condition): Condition[] {
  return condition.type === "and" ? condition.children : [];
}

/** 条件が空（全作品） */
export function isEmptyCondition(condition: Condition): boolean {
  return condition.type === "and" && condition.children.length === 0;
}

/** 条件の木のどこかに bookmarked がある（お気に入りの切り替えで所属が変わりうる） */
export function usesBookmarked(condition: Condition): boolean {
  switch (condition.type) {
    case "bookmarked":
      return true;
    case "and":
    case "or":
      return condition.children.some(usesBookmarked);
    case "not":
      return usesBookmarked(condition.child);
    default:
      return false;
  }
}
