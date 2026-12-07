// 検索条件（LibraryQuery）と条件の木の境目。画面の編集の途中の木（行を外す・今の絞り込みを足す）は、
// 検索条件へ戻すとき normalizeQuery の寄せ方（欄へ寄せ、残りを extra に置く）に通す。
import {
  EMPTY_QUERY,
  libraryQuerySchema,
  type Condition,
  type LibraryQuery,
} from "@mimimilli/shared";

export function queryOfCondition(condition: Condition): LibraryQuery {
  return libraryQuerySchema.parse({ ...EMPTY_QUERY, extra: condition });
}
