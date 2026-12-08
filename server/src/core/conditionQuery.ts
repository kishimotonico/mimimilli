// 条件の木による作品一覧・グループの値一覧・件数（fixture アダプタの評価。real は SQL で同じ意味を返す）。
import type {
  GroupValueItem,
  Condition,
  PathCount,
  WorkIdsResponse,
  WorkSummary,
} from "@mimimilli/shared";
import { buildGroupValues, buildPathCounts } from "./groupValues.ts";
import type {
  ConditionGroupQuery,
  ConditionWorkIdsQuery,
  ConditionWorksQuery,
  EvalContext,
} from "../adapter/condition.ts";
import { createMatcher } from "./condition.ts";
import {
  computeCollectionStats,
  sortWorkSummaries,
  worksOrderOf,
  type WorkSummaryPage,
} from "./worksQuery.ts";

function matchedAndSorted(
  works: WorkSummary[],
  query: ConditionWorkIdsQuery,
  ctx: EvalContext,
): WorkSummary[] {
  const idSet = query.ids === undefined ? null : new Set(query.ids);
  const matches = createMatcher(query.condition, ctx);
  const matched = works.filter((work) => (idSet === null || idSet.has(work.id)) && matches(work));
  return sortWorkSummaries(matched, worksOrderOf(query.sort, query.seed));
}

export function queryWorkIdsByCondition(
  works: WorkSummary[],
  query: ConditionWorkIdsQuery,
  ctx: EvalContext,
): WorkIdsResponse {
  const sorted = matchedAndSorted(works, query, ctx);
  return {
    ids: sorted.map((work) => work.id),
    bookmarkedIds: sorted.filter((work) => work.bookmarked).map((work) => work.id),
  };
}

export function queryWorksByCondition(
  works: WorkSummary[],
  query: ConditionWorksQuery,
  ctx: EvalContext,
): WorkSummaryPage {
  const sorted = matchedAndSorted(works, query, ctx);
  const start = (query.page - 1) * query.limit;
  return {
    items: sorted.slice(start, start + query.limit),
    total: sorted.length,
    stats: computeCollectionStats(sorted),
  };
}

export function groupWorksByCondition(
  works: WorkSummary[],
  query: ConditionGroupQuery,
  ctx: EvalContext,
): GroupValueItem[] {
  return buildGroupValues(
    query.groupBy,
    works.filter(createMatcher(query.condition, ctx)),
    query.groupSort,
    ctx.timeZone,
  );
}

/** 条件に一致する作品のタグから、パスごとの作品数を求める */
export function groupPathCountsByCondition(
  works: WorkSummary[],
  query: ConditionGroupQuery,
  ctx: EvalContext,
): PathCount[] {
  return buildPathCounts(
    works.filter(createMatcher(query.condition, ctx)).map((work) => work.tags),
  );
}

export function countWorksByConditions(
  works: WorkSummary[],
  conditions: Condition[],
  ctx: EvalContext,
): number[] {
  return conditions.map((condition) => works.filter(createMatcher(condition, ctx)).length);
}
