import type { InvalidateQueryFilters, Query, QueryClient } from "@tanstack/react-query";

/** invalidateQueries の代わりに使う。初回取得中（data なし）の取得は、そのまま invalidate すると
 *  進行中の取得に合流して変更前の応答が残るので、observer があり取り直されるものだけ、先に取り消して変更後の値で取り直す。
 *  refetchType: "none" では取得を取り消さない（初回読み込みを宙づりにしない）。代わりに、無効化の時点で取得中だった
 *  クエリは、その取得が終わったあとにもう一度 stale にする（古い応答の success で stale が消えるのを防ぐ）。
 *  その待ちは呼び出し側を止めない */
export async function invalidateFresh(
  queryClient: QueryClient,
  filters: InvalidateQueryFilters,
): Promise<void> {
  if (filters.refetchType !== "none") {
    await queryClient.cancelQueries({
      ...filters,
      predicate: (query) =>
        query.state.data === undefined &&
        query.state.fetchStatus === "fetching" &&
        query.isActive() &&
        (filters.predicate?.(query) ?? true),
    });
    await queryClient.invalidateQueries(filters);
    return;
  }
  const fetching = queryClient.getQueryCache().findAll({
    ...filters,
    predicate: (query) =>
      query.state.fetchStatus === "fetching" && (filters.predicate?.(query) ?? true),
  });
  await queryClient.invalidateQueries(filters);
  for (const query of fetching) invalidateAfterSettled(queryClient, query);
}

function invalidateAfterSettled(queryClient: QueryClient, query: Query): void {
  const cache = queryClient.getQueryCache();
  const unsubscribe = cache.subscribe((event) => {
    if (event.query !== query) return;
    // 取得中に remove されたクエリは、取得が終わったことを知らせずに消える。無効化せず待ちだけ解く
    if (event.type === "removed") {
      unsubscribe();
      return;
    }
    if (query.state.fetchStatus === "fetching") return;
    unsubscribe();
    void queryClient.invalidateQueries({
      queryKey: query.queryKey,
      exact: true,
      refetchType: "none",
    });
  });
  // 無効化を待つあいだに、取得がすでに終わっていた場合
  if (query.state.fetchStatus !== "fetching") {
    unsubscribe();
    void queryClient.invalidateQueries({
      queryKey: query.queryKey,
      exact: true,
      refetchType: "none",
    });
  }
}
