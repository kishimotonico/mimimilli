// 値の候補（POST /library/groups）の共通フック。値一覧・クイックオーバーレイ・
// 選んだ値のチップ・「＋タグ」が同じ取得ロジックを共有し、母集団が同じなら query キーも共有する。

import { hashKey, queryOptions, useQuery } from "@tanstack/react-query";
import {
  type GroupBy,
  type GroupSortId,
  type GroupValueItem,
  type LibraryQuery,
} from "@mimimilli/shared";
import { getLibraryGroups } from "../../../entities/library/api";
import { groupsRequest } from "../../../entities/library/model/libraryRequest";
import { LIBRARY_QUERY_KEYS } from "../../../entities/library/queryKeys";
import { assertGroupValueItems } from "./libraryPresentation";
import { groupByKey } from "../../../entities/smart-folder/groupByKey";

/** 値がまだ無い間の値一覧。毎回新しい空配列にしない（表示行の組み直しを避ける） */
export const NO_GROUP_VALUES: readonly GroupValueItem[] = [];

/** 候補を数える母集団。サイドバーのクイックオーバーレイは定義の検索条件だけ、ほかは開いている一覧の今の検索条件 */
export interface GroupValueScope {
  /** 候補を数える検索条件 */
  query: LibraryQuery;
  /** 開いている定義の検索条件。取り直す間の前の結果は、同じ定義のものだけを出す */
  definition: LibraryQuery;
  group?: { by: GroupBy; value: string } | null;
}

function groupsQueryOptions(
  groupBy: GroupBy | null,
  scope: GroupValueScope,
  /** null なら取得しない */
  groupSort: GroupSortId | null,
  /** 検索条件が変わる間、同じグループ分けの前の結果を出したままにする（入力のたびに一覧が空にならない） */
  { keepPrevious = false }: { keepPrevious?: boolean } = {},
) {
  const { query, definition, group = null } = scope;
  const ready = groupBy !== null && groupSort !== null;
  const request = ready ? groupsRequest({ query, group }, groupBy, groupSort) : null;
  return queryOptions({
    queryKey: LIBRARY_QUERY_KEYS.groups(request ?? {}),
    // 取り直す間の placeholder を同じ定義の前の結果だけに限るための印（結果は本文だけで決まる）
    meta: { definition: hashKey([definition]) },
    queryFn: async ({ signal }) => {
      const response = await getLibraryGroups(request!, { signal });
      return { ...response, items: assertGroupValueItems(groupBy!, response.items) };
    },
    enabled: ready,
    placeholderData: keepPrevious
      ? (previous, previousQuery) => {
          const key = previousQuery?.queryKey[1] as { groupBy?: GroupBy } | undefined;
          return key?.groupBy !== undefined &&
            groupBy !== null &&
            groupByKey(key.groupBy) === groupByKey(groupBy) &&
            previousQuery?.meta?.definition === hashKey([definition])
            ? previous
            : undefined;
        }
      : undefined,
  });
}

/** 値の候補（応答の items）。取得しない（groupSort が null）ときは待機する */
export function useGroupValuesQuery(...args: Parameters<typeof groupsQueryOptions>) {
  return useQuery({ ...groupsQueryOptions(...args), select: (response) => response.items });
}

/** 値の候補と、パスごとの作品数（groupBy が tag のときの paths）。「＋タグ」の候補 */
export function useGroupsResponseQuery(...args: Parameters<typeof groupsQueryOptions>) {
  return useQuery(groupsQueryOptions(...args));
}
