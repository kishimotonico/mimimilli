// スマートフォルダーの条件の木の評価（ADR-0040）。real の compileCondition と同じ意味表に従う。
import type { Condition, WorkSummary } from "@mimimilli/shared";
import type { EvalContext } from "../adapter/condition.ts";
import { inRange, lowerDates, type EvalCondition } from "./conditionLower.ts";
import { textMatcher } from "./worksQuery.ts";

export type WorkMatcher = (work: WorkSummary) => boolean;

/** 条件の木を作品の判定関数にする。日付の境は最初に1回だけ UTC の時刻へ下ろし、検索語の正規化も木の構築時に1回だけ行う */
export function createMatcher(condition: Condition, ctx: EvalContext): WorkMatcher {
  return matcherOf(lowerDates(condition, ctx));
}

function matcherOf(condition: EvalCondition): WorkMatcher {
  switch (condition.type) {
    case "and": {
      const children = condition.children.map((child) => matcherOf(child));
      return (work) => children.every((child) => child(work));
    }
    case "or": {
      const children = condition.children.map((child) => matcherOf(child));
      return (work) => children.some((child) => child(work));
    }
    case "not": {
      const child = matcherOf(condition.child);
      return (work) => !child(work);
    }
    case "tag":
      return (work) => (work.tags as string[]).includes(condition.tag);
    case "tagUnder": {
      const under = `${condition.path}/`;
      return (work) => work.tags.some((tag) => tag.startsWith(under));
    }
    case "duration":
      return (work) =>
        work.totalDurationSec !== null &&
        (condition.op === "gte"
          ? work.totalDurationSec >= condition.sec
          : work.totalDurationSec <= condition.sec);
    case "bookmarked":
      return (work) => work.bookmarked;
    case "played":
      return (work) => work.lastPlayedAt !== null;
    case "playedAtRange":
      return (work) => inRange(work.lastPlayedAt, condition);
    case "addedAtRange":
      return (work) => inRange(work.addedAt, condition);
    case "hasError":
      return (work) => work.status !== "ok";
    case "text":
      return textMatcher(condition.q);
  }
}
