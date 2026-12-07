// 条件の述語のスキーマ。保存形の条件の木（condition.ts）と、検索条件の extra（extraCondition.ts）が
// 同じ規則を使うための共通部品。値の検証と正規化はここ1か所にある。
import { z } from "zod";
import type { Predicate } from "./condition.ts";
import { isIsoDate, isYearValue, type IsoDate } from "./dateValue.ts";
import { normalizeTagPath, RESERVED_TAG_PREFIX, tagSchema } from "./tagNormalize.ts";

/** 日数の上限（約100年）。基準時刻からの日付計算が範囲外にならない値 */
export const MAX_WITHIN_DAYS = 36500;
export const daysSchema = z.number().int().positive().max(MAX_WITHIN_DAYS);

export const dayOpSchema = z.enum(["within", "before"]);

/** タグのパターン `path/*` の path（`/*` は含めない）の正規形 */
export const tagPathSchema = z.string().transform((s, ctx) => {
  const path = normalizeTagPath(s);
  if (path === null) {
    ctx.addIssue({ code: "custom", message: "タグのパスを正規化できません" });
    return z.NEVER;
  }
  if (path.startsWith(RESERVED_TAG_PREFIX)) {
    ctx.addIssue({
      code: "custom",
      message: `タグを予約文字 "${RESERVED_TAG_PREFIX}" から始めることはできません`,
    });
    return z.NEVER;
  }
  return path;
});

export const isoDateSchema = z.custom<IsoDate>(
  (value) => typeof value === "string" && isIsoDate(value),
  { message: "日付は実在する 1970-01-01〜9998-12-31 の YYYY-MM-DD で指定してください" },
);

export const yearSchema = z.string().refine(isYearValue, {
  message: "年は 1970〜9998 で指定してください",
});

/** 片方は省ける。両方空は不可で、両方あるときは from <= to */
function dateRangeSchema<T extends "addedRange" | "playedRange">(type: T) {
  return z
    .strictObject({
      type: z.literal(type),
      from: isoDateSchema.optional(),
      to: isoDateSchema.optional(),
    })
    .refine((range) => range.from !== undefined || range.to !== undefined, {
      message: "日付の範囲は始めか終わりのどちらかが必要です",
    })
    .refine(
      (range) => range.from === undefined || range.to === undefined || range.from <= range.to,
      { message: "日付の範囲は始めが終わりより後です" },
    );
}

/** 述語のスキーマ。値を検証して正規形にする。長さの秒の上限だけが使う側で違う */
export function predicateSchema(options: {
  maxDurationSec?: number;
}): z.ZodType<Predicate, unknown> {
  const sec = z.number().int().nonnegative();
  return z.union([
    z.strictObject({ type: z.literal("tag"), tag: tagSchema }),
    z.strictObject({ type: z.literal("tagUnder"), path: tagPathSchema }),
    z.strictObject({
      type: z.literal("duration"),
      op: z.enum(["gte", "lte"]),
      sec: options.maxDurationSec === undefined ? sec : sec.max(options.maxDurationSec),
    }),
    z.strictObject({ type: z.literal("bookmarked") }),
    z.strictObject({ type: z.literal("played") }),
    z.strictObject({ type: z.literal("played"), op: dayOpSchema, days: daysSchema }),
    dateRangeSchema("playedRange"),
    z.strictObject({ type: z.literal("added"), op: dayOpSchema, days: daysSchema }),
    dateRangeSchema("addedRange"),
    z.strictObject({ type: z.literal("addedYear"), year: yearSchema }),
    z.strictObject({ type: z.literal("hasError") }),
    z.strictObject({ type: z.literal("text"), q: z.string().trim().min(1) }),
  ]);
}
