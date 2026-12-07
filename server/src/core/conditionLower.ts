// 条件の木の日付の述語を、UTC の時刻の境（ISO 文字列）の比較に下ろす。評価のはじめに1回だけ行い、
// core の createMatcher と real の compileCondition は下ろした木を比べるだけにする。
import type { Condition, Predicate } from "@mimimilli/shared";
import type { EvalContext } from "../adapter/condition.ts";
import { localDayStartUtc, nextDate } from "./localDay.ts";

const DAY_MS = 86_400_000;

/** 追加・最終再生の時刻の範囲。gte 以上、lt 未満。どちらも省ける */
export interface InstantRange {
  gte?: string;
  lt?: string;
}

type DatePredicateType = "played" | "added" | "addedRange" | "playedRange" | "addedYear";

export type EvalPredicate =
  | Exclude<Predicate, { type: DatePredicateType }>
  | { type: "played" }
  | ({ type: "addedAtRange" } & InstantRange)
  | ({ type: "playedAtRange" } & InstantRange);

export type EvalCondition =
  | { type: "and"; children: EvalCondition[] }
  | { type: "or"; children: EvalCondition[] }
  | { type: "not"; child: EvalCondition }
  | EvalPredicate;

const iso = (ms: number): string => new Date(ms).toISOString();

function dayRange(from: string | undefined, to: string | undefined, timeZone: string) {
  const range: InstantRange = {};
  if (from !== undefined) range.gte = iso(localDayStartUtc(from, timeZone));
  if (to !== undefined) range.lt = iso(localDayStartUtc(nextDate(to), timeZone));
  return range;
}

function withinOrBefore(op: "within" | "before", days: number, now: number): InstantRange {
  const cutoff = iso(now - days * DAY_MS);
  return op === "within" ? { gte: cutoff } : { lt: cutoff };
}

function lowerPredicate(predicate: Predicate, ctx: EvalContext): EvalPredicate {
  switch (predicate.type) {
    case "played":
      return "op" in predicate
        ? { type: "playedAtRange", ...withinOrBefore(predicate.op, predicate.days, ctx.now) }
        : { type: "played" };
    case "added":
      return { type: "addedAtRange", ...withinOrBefore(predicate.op, predicate.days, ctx.now) };
    case "playedRange":
      return { type: "playedAtRange", ...dayRange(predicate.from, predicate.to, ctx.timeZone) };
    case "addedRange":
      return { type: "addedAtRange", ...dayRange(predicate.from, predicate.to, ctx.timeZone) };
    case "addedYear":
      return {
        type: "addedAtRange",
        ...dayRange(`${predicate.year}-01-01`, `${predicate.year}-12-31`, ctx.timeZone),
      };
    default:
      return predicate;
  }
}

export function lowerDates(condition: Condition, ctx: EvalContext): EvalCondition {
  switch (condition.type) {
    case "and":
    case "or":
      return {
        type: condition.type,
        children: condition.children.map((child) => lowerDates(child, ctx)),
      };
    case "not":
      return { type: "not", child: lowerDates(condition.child, ctx) };
    default:
      return lowerPredicate(condition, ctx);
  }
}

/** 範囲に入る（NULL は入らない） */
export function inRange(value: string | null, range: InstantRange): boolean {
  if (value === null) return false;
  return (
    (range.gte === undefined || value >= range.gte) && (range.lt === undefined || value < range.lt)
  );
}
