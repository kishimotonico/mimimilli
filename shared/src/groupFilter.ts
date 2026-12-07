// グループ分け（ADR-0040）の定義と、その値から述語への変換。値の検証と正規化もここ1か所で行い、
// server の評価・値の検証・client のチップと保存が同じ規則を使う。
import { z } from "zod";
import { prefixSchema, type Predicate } from "./condition.ts";
import type { GroupSortId } from "./library.ts";
import { isYearValue } from "./dateValue.ts";
import { normalizeTag, tagSchema, type NormalizedTag } from "./tagNormalize.ts";

export const groupBySchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("prefix"), prefix: prefixSchema }),
  z.object({ kind: z.literal("tag") }),
  z.object({ kind: z.literal("addedYear") }),
]);
export type GroupBy = z.infer<typeof groupBySchema>;

/** グループ分けを一意に表す文字列（`prefix:cv`・`tag`・`addedYear`）。クエリ文字列とキャッシュキーに使う */
export function groupByKey(groupBy: GroupBy): string {
  return groupBy.kind === "prefix" ? `prefix:${groupBy.prefix}` : groupBy.kind;
}

/** groupByKey の逆。読めない文字列は null */
export function parseGroupByKey(key: string): GroupBy | null {
  const candidate = key.startsWith("prefix:")
    ? { kind: "prefix", prefix: key.slice("prefix:".length) }
    : { kind: key };
  const parsed = groupBySchema.safeParse(candidate);
  return parsed.success ? parsed.data : null;
}

/** グループ分けを付けたときの値の並びの初期値。追加年は新しい年が先、それ以外は件数の多い順 */
export function defaultGroupSort(groupBy: GroupBy): GroupSortId {
  return groupBy.kind === "addedYear" ? "name-desc" : "count-desc";
}

/** グループの値を、グループ分けの種類に合わせて検証・正規化する。使えない値は null。
 *  tag は完全なタグ、prefix は prefix を除いた値、addedYear は 1970〜9998 の年 */
export function normalizeGroupValue(by: GroupBy, value: string): string | null {
  switch (by.kind) {
    case "addedYear":
      return isYearValue(value) ? value : null;
    case "tag":
      return normalizedRealTag(value);
    case "prefix": {
      const tag = normalizedRealTag(`${by.prefix}/${value}`);
      const head = `${by.prefix}/`;
      return tag !== null && tag.startsWith(head) ? tag.slice(head.length) : null;
    }
  }
}

function normalizedRealTag(tag: string): NormalizedTag | null {
  const parsed = tagSchema.safeParse(tag);
  return parsed.success ? normalizeTag(parsed.data) : null;
}

type GroupPredicate = Extract<Predicate, { type: "tag" | "addedYear" }>;

/** 正規化済みのグループの値を条件の述語にする */
export function groupPredicate(by: GroupBy, value: string): GroupPredicate {
  switch (by.kind) {
    case "prefix":
      return { type: "tag", tag: `${by.prefix}/${value}` };
    case "tag":
      return { type: "tag", tag: value };
    case "addedYear":
      return { type: "addedYear", year: value };
  }
}
