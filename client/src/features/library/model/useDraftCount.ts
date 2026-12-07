import { useQuery } from "@tanstack/react-query";
import { INITIAL_SORT, type GroupBy, type LibraryQuery } from "@mimimilli/shared";
import { getLibraryWorks } from "../../../entities/library/api";
import { LIBRARY_QUERY_KEYS } from "../../../entities/library/queryKeys";
import { useDebouncedValue } from "../../../shared/lib/useDebouncedValue";

/** 入力のたびに投げないための待ち */
const COUNT_DEBOUNCE_MS = 250;

/**
 * 条件のモーダルの件数。下書きの検索条件を、適用後の一覧と同じ本文（検索条件・選んだ値）で数える（POST /library/works の limit: 0）。
 * 並びは件数に影響しないので固定。取得中は前の件数を出したまま（isPlaceholderData）にする
 */
export function useDraftCount(query: LibraryQuery, group: { by: GroupBy; value: string } | null) {
  const settled = useDebouncedValue(query, COUNT_DEBOUNCE_MS);
  const body = {
    query: settled,
    ...(group ? { group } : {}),
    sort: INITIAL_SORT,
    page: 1,
    limit: 0,
  };
  const result = useQuery({
    queryKey: LIBRARY_QUERY_KEYS.count(body),
    queryFn: ({ signal }) => getLibraryWorks(body, { signal }),
    select: (page) => page.total,
    placeholderData: (previous) => previous,
  });
  return {
    total: result.data,
    /** 前の件数を出している間（新しい件数を取得中）と、入力の待ちの間 */
    stale: result.isPlaceholderData || settled !== query,
  };
}
