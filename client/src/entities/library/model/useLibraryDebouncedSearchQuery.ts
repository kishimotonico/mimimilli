import { useDebouncedValue } from "../../../shared/lib/useDebouncedValue";

/** 検索クエリのデバウンス時間。1文字ごとの全件検索発行を間引く */
const SEARCH_DEBOUNCE_MS = 250;

/** 作品クエリのキーに渡す検索語。Suspense境界の外で維持して連続入力を間引く。
 *  間引くのは同じ範囲（scopeKey）の中の打鍵だけ。範囲が変わる描画と空への変更は同じ描画で反映し、
 *  前の検索語で別の一覧を取りに行かない */
export function useLibraryDebouncedSearchQuery(searchQuery: string, scopeKey: string) {
  return useDebouncedValue(searchQuery, SEARCH_DEBOUNCE_MS, searchQuery === "", scopeKey);
}
