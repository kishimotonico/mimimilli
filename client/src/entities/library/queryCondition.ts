// 条件の木を検索条件へ戻す（欄へ寄せ、寄せられない項は extra に残す）。
import {
  EMPTY_QUERY,
  libraryQuerySchema,
  type Condition,
  type LibraryQuery,
} from "@mimimilli/shared";

export function queryOfCondition(condition: Condition): LibraryQuery {
  return libraryQuerySchema.parse({ ...EMPTY_QUERY, extra: condition });
}
