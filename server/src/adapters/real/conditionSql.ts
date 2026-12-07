// 条件の木の SQL コンパイル（ADR-0040）。core の createMatcher と同じ意味表に従う。
// 各葉は CASE WHEN … THEN 1 ELSE 0 END で必ず 0 か 1 を返し、その上に NOT・AND・OR を組む。
import { japaneseSortKey, type Condition } from "@mimimilli/shared";
import type { EvalContext } from "../../adapter/condition.ts";
import {
  lowerDates,
  type EvalCondition,
  type EvalPredicate,
  type InstantRange,
} from "../../core/conditionLower.ts";
import { textSearchCondition } from "./workQuerySql.ts";

export interface SqlFragment {
  sql: string;
  bindings: Array<string | number>;
}

function tagExists(whereSql: string, bindings: Array<string | number>): SqlFragment {
  return {
    sql: `EXISTS (
      SELECT 1
      FROM main.work_tags AS cond_work_tags
      INNER JOIN main.tags AS cond_tags ON cond_tags.id = cond_work_tags.tag_id
      WHERE cond_work_tags.work_id = works.id AND ${whereSql}
    )`,
    bindings,
  };
}

/** 範囲の比較。NULL は比較で外れる */
function instantRange(column: string, range: InstantRange): SqlFragment {
  const parts: string[] = [];
  const bindings: string[] = [];
  if (range.gte !== undefined) {
    parts.push(`${column} >= ?`);
    bindings.push(range.gte);
  }
  if (range.lt !== undefined) {
    parts.push(`${column} < ?`);
    bindings.push(range.lt);
  }
  return { sql: parts.length > 0 ? parts.join(" AND ") : `${column} IS NOT NULL`, bindings };
}

function leaf(condition: EvalPredicate): SqlFragment {
  switch (condition.type) {
    case "tag":
      return tagExists("cond_tags.name = ?", [condition.tag]);
    case "tagUnder":
      return tagExists("cond_tags.name >= ? AND cond_tags.name < ?", [
        `${condition.path}/`,
        `${condition.path}0`,
      ]);
    case "duration":
      return {
        sql: `works.total_duration_sec ${condition.op === "gte" ? ">=" : "<="} ?`,
        bindings: [condition.sec],
      };
    case "bookmarked":
      return { sql: "work_states.bookmarked = 1", bindings: [] };
    case "played":
      return { sql: "work_states.last_played_at IS NOT NULL", bindings: [] };
    case "playedAtRange":
      return instantRange("work_states.last_played_at", condition);
    case "addedAtRange":
      return instantRange("work_states.added_at", condition);
    case "hasError":
      return { sql: "works.status != 'ok'", bindings: [] };
    case "text": {
      if (condition.q === "") return { sql: "1", bindings: [] };
      return textSearchCondition(japaneseSortKey(condition.q), condition.q);
    }
  }
}

function join(operator: "AND" | "OR", identity: "1" | "0", parts: SqlFragment[]): SqlFragment {
  if (parts.length === 0) return { sql: identity, bindings: [] };
  return {
    sql: `(${parts.map((part) => part.sql).join(` ${operator} `)})`,
    bindings: parts.flatMap((part) => part.bindings),
  };
}

/** 0 か 1 を返す式。works と work_states（user.work_states）が FROM にあることが前提 */
export function compileCondition(condition: Condition, ctx: EvalContext): SqlFragment {
  return compileEval(lowerDates(condition, ctx));
}

function compileEval(condition: EvalCondition): SqlFragment {
  switch (condition.type) {
    case "and":
      return join(
        "AND",
        "1",
        condition.children.map((child) => compileEval(child)),
      );
    case "or":
      return join(
        "OR",
        "0",
        condition.children.map((child) => compileEval(child)),
      );
    case "not": {
      const inner = compileEval(condition.child);
      return { sql: `(NOT ${inner.sql})`, bindings: inner.bindings };
    }
    default: {
      const fragment = leaf(condition);
      return { sql: `(CASE WHEN ${fragment.sql} THEN 1 ELSE 0 END)`, bindings: fragment.bindings };
    }
  }
}
