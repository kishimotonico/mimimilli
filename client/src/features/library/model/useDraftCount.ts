import { useQuery } from "@tanstack/react-query";
import { INITIAL_SORT, type GroupBy, type GroupSortId, type LibraryQuery } from "@mimimilli/shared";
import { getLibraryWorks } from "../../../entities/library/api";
import { LIBRARY_QUERY_KEYS } from "../../../entities/library/queryKeys";
import { useDebouncedValue } from "../../../shared/lib/useDebouncedValue";
import { useGroupValuesQuery } from "./useGroupValuesQuery";

/** 入力のたびに投げないための待ち */
const COUNT_DEBOUNCE_MS = 250;

/**
 * 条件のモーダルの件数。下書きの検索条件を、適用後の一覧と同じ本文で数える。
 * 作品一覧は作品の数（POST /library/works の limit: 0。並びは件数に影響しないので固定）、
 * 値一覧は値の数（POST /library/groups。バーの件数と同じ単位）。取得中は前の件数を出したまま（stale）にする
 */
export function useDraftCount(
  query: LibraryQuery,
  group: { by: GroupBy; value: string } | null,
  valueList: { groupBy: GroupBy; groupSort: GroupSortId; definition: LibraryQuery } | null,
) {
  const settled = useDebouncedValue(query, COUNT_DEBOUNCE_MS);
  const body = {
    query: settled,
    ...(group ? { group } : {}),
    sort: INITIAL_SORT,
    page: 1,
    limit: 0,
  };
  const works = useQuery({
    queryKey: LIBRARY_QUERY_KEYS.count(body),
    queryFn: ({ signal }) => getLibraryWorks(body, { signal }),
    select: (page) => page.total,
    placeholderData: (previous) => previous,
    enabled: valueList === null,
  });
  const values = useGroupValuesQuery(
    valueList?.groupBy ?? null,
    { query: settled, definition: valueList?.definition ?? settled, group: null },
    valueList?.groupSort ?? null,
    { keepPrevious: true },
  );
  const result = valueList === null ? works : values;
  return {
    total: valueList === null ? works.data : values.data?.length,
    /** 前の件数を出している間（新しい件数を取得中）と、入力の待ちの間 */
    stale: result.isPlaceholderData || settled !== query,
  };
}
