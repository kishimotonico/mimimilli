import type { EvalContext } from "../adapter/condition.ts";

/** 評価の文脈。基準時刻はリクエストごとに1回作る */
export function createEvalContext(timeZone: string): EvalContext {
  return { now: Date.now(), timeZone };
}
