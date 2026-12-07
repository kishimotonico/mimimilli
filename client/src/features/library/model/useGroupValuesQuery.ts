// 値の候補（POST /library/groups）の共通フック。値一覧・クイックオーバーレイ・
// パンくずの値・「＋絞り込み」が同じ取得ロジックを共有し、母集団が同じなら query キーも共有する。

import { hashKey, useQuery } from "@tanstack/react-query";
import {
  normalizeSearchQuery,
  type GroupBy,
  type GroupSortId,
  type GroupValueItem,
  type LibraryQuery,
  type NormalizedTag,
} from "@mimimilli/shared";
import { getLibraryGroups } from "../../../entities/library/api";
import {
  groupsRequest,
  requestKeyPart,
  requireRequest,
} from "../../../entities/library/model/libraryRequest";
import { LIBRARY_QUERY_KEYS } from "../../../entities/library/queryKeys";
import { assertGroupValueItems } from "./libraryPresentation";
import { groupByKey } from "../../../entities/smart-folder/groupByKey";

/** 値がまだ無い間の値一覧。毎回新しい空配列にしない（表示行の組み直しを避ける） */
export const NO_GROUP_VALUES: readonly GroupValueItem[] = [];

/** 候補を数える母集団。サイドバーのクイックオーバーレイは絞り込み無し、ほかは開いている一覧のチップと検索語 */
export interface GroupValueScope {
  /** 開いている定義の検索条件 */
  query: LibraryQuery;
  group?: { by: GroupBy; value: string } | null;
  tags?: readonly NormalizedTag[];
  q?: string;
}

export function useGroupValuesQuery(
  groupBy: GroupBy | null,
  scope: GroupValueScope,
  /** null なら取得しない */
  groupSort: GroupSortId | null,
  /** 検索語・チップが変わる間、同じグループ分けの前の結果を出したままにする（入力のたびに一覧が空にならない） */
  { keepPrevious = false }: { keepPrevious?: boolean } = {},
) {
  const { query, group = null, tags = [], q = "" } = scope;
  const ready = groupBy !== null && groupSort !== null;
  const part = ready
    ? groupsRequest(
        { query, selectedTags: tags, q: normalizeSearchQuery(q), group },
        groupBy,
        groupSort,
      )
    : null;
  return useQuery({
    queryKey: LIBRARY_QUERY_KEYS.groups(part ? requestKeyPart(part) : {}),
    // 取り直す間の placeholder を同じ定義の前の結果だけに限るための印（結果は本文だけで決まる）
    meta: { definition: hashKey([query]) },
    queryFn: async ({ signal }) => {
      const response = await getLibraryGroups(requireRequest(part!), { signal });
      return { ...response, items: assertGroupValueItems(groupBy!, response.items) };
    },
    select: (response) => response.items,
    enabled: ready,
    placeholderData: keepPrevious
      ? (previous, previousQuery) => {
          const key = previousQuery?.queryKey[1] as { groupBy?: GroupBy } | undefined;
          return key?.groupBy !== undefined &&
            groupBy !== null &&
            groupByKey(key.groupBy) === groupByKey(groupBy) &&
            previousQuery?.meta?.definition === hashKey([query])
            ? previous
            : undefined;
        }
      : undefined,
  });
}
