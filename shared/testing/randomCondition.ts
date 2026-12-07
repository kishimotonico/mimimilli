// テスト専用（本体のバンドルには入れない。`@mimimilli/shared/testing`）。条件の木を乱数で作る道具。
// server の正規化の性質テストと、client の URL の往復の性質テストが同じ形の木を作る。
import type { Condition } from "../src/index.ts";

/** 固定の種から乱数を作る */
export function rng(seed: number): () => number {
  let state = seed;
  return () => {
    state = Math.imul(state ^ (state >>> 15), state | 1);
    state ^= state + Math.imul(state ^ (state >>> 7), state | 61);
    return ((state ^ (state >>> 14)) >>> 0) / 4294967296;
  };
}

const tag = (name: string): Condition => ({ type: "tag", tag: name });
const under = (path: string): Condition => ({ type: "tagUnder", path: path as never });
const text = (q: string): Condition => ({ type: "text", q });

/** 述語の池。入れ子の下に置いても欄へ寄せられる述語（タグ・語・お気に入りなど）と、寄せられずに残る述語を含む */
export const PREDICATE_POOL: readonly Condition[] = [
  tag("a"),
  tag("b"),
  tag("c"),
  under("cv"),
  under("x/y"),
  text("雨"),
  text("ねこ"),
  text("a b"),
  { type: "bookmarked" },
  { type: "hasError" },
  { type: "played" },
  { type: "played", op: "within", days: 7 },
  { type: "played", op: "before", days: 30 },
  { type: "playedRange", from: "2026-01-01" as never },
  { type: "added", op: "within", days: 30 },
  { type: "added", op: "before", days: 400 },
  { type: "addedYear", year: "2025" },
  { type: "addedYear", year: "2026" },
  { type: "duration", op: "gte", sec: 600 },
  { type: "duration", op: "lte", sec: 1800 },
  { type: "duration", op: "gte", sec: 90 },
  { type: "duration", op: "lte", sec: 3600 },
];

/** URL・JSON の区切りになりうる文字を含む述語。往復のテストが池に足して使う */
export const SPECIAL_CHARACTER_PREDICATES: readonly Condition[] = [
  tag("a&b=c#d%e+f?"),
  text("=&+#%"),
  text("\"' ,{}"),
  { type: "addedRange", from: "2026-01-01" as never, to: "2026-02-01" as never },
];

export function randomTree(
  random: () => number,
  depth: number,
  pool: readonly Condition[] = PREDICATE_POOL,
): Condition {
  const roll = random();
  if (depth === 0 || roll < 0.35) return pool[Math.floor(random() * pool.length)]!;
  if (roll < 0.5) return { type: "not", child: randomTree(random, depth - 1, pool) };
  const children = Array.from({ length: 1 + Math.floor(random() * 3) }, () =>
    randomTree(random, depth - 1, pool),
  );
  return roll < 0.75 ? { type: "and", children } : { type: "or", children };
}
