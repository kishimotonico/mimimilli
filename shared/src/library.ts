// ライブラリ（並び順・値一覧）の契約。
import { z } from "zod";
import { coverValueSchema } from "./cover.ts";

export { compareUtf8Bytes } from "./text.ts";

// ── ソート ───────────────────────────────────────────────────

export const sortIdSchema = z.enum([
  "added-desc",
  "added-asc",
  "title-asc",
  "title-desc",
  "duration-desc",
  "duration-asc",
  "last-played",
  "random",
  "id-asc",
]);
export type SortId = z.infer<typeof sortIdSchema>;

/** 起動直後の引き継ぎの初期値（最後に使ったソートが無いとき） */
export const INITIAL_SORT: SortId = "added-desc";

/** random ソート用 seed の上限。契約（GET /smart-folders/:id/works の seed）の範囲と同じ */
export const MAX_RANDOM_SEED = 0x7fffffff;

export function isRandomSeed(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 0 && (value as number) <= MAX_RANDOM_SEED;
}

/** random ソート用 seed。0 以上 MAX_RANDOM_SEED 以下の整数。 */
export function createRandomSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0]! & MAX_RANDOM_SEED;
}

// ── 値一覧 ───────────────────────────────────────────────────

/** 値一覧の代表カバー1件。カバー画像配信（GET /media/cover/:id）が作品単位のルートしか
 *  持たないため、コラージュ描画に必要な workId を持たせる（coverValueSchema 単体には無い）。 */
export const groupValueCoverSchema = coverValueSchema.extend({ workId: z.string() });

/** 値一覧の並び（向き込み）。名前は読み（sortKey）の順 */
export const groupSortIdSchema = z.enum([
  "count-desc",
  "count-asc",
  "name-asc",
  "name-desc",
  "duration-desc",
  "duration-asc",
  "added-desc",
  "last-played",
]);
export type GroupSortId = z.infer<typeof groupSortIdSchema>;

export const groupValueItemSchema = z.object({
  value: z.string(),
  /** 値の読み。名前順の第1キー */
  sortKey: z.string(),
  /** その値に属する作品の追加日時の最大 */
  lastAddedAt: z.string(),
  /** その値に属する作品の最終再生日時の最大。1件も再生していなければ null */
  lastPlayedAt: z.string().nullable(),
  count: z.number().int().nonnegative(),
  /** その値に属する全作品の再生時間合計（秒）。totalDurationSec が未知（null）の作品は合算から除く */
  durationSec: z.number().nonnegative(),
  /** 代表カバー。追加日時の新しい順で最大4件、cover未設定の作品は含まない */
  covers: z.array(groupValueCoverSchema).max(4),
});
export type GroupValueItem = z.infer<typeof groupValueItemSchema>;
export const groupValueListSchema = z.array(groupValueItemSchema);

/** パスごとの作品数。そのパス配下のタグを1つでも持つ作品の数（同じ作品は1回） */
export const pathCountSchema = z.object({
  path: z.string(),
  count: z.number().int().nonnegative(),
});
export type PathCount = z.infer<typeof pathCountSchema>;

/** POST /library/groups の応答。paths は groupBy が tag のときだけ */
export const libraryGroupsResponseSchema = z.object({
  items: groupValueListSchema,
  paths: z.array(pathCountSchema).nullable(),
});
export type LibraryGroupsResponse = z.infer<typeof libraryGroupsResponseSchema>;
