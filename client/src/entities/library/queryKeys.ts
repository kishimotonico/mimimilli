// 作品一覧・作品ID・値一覧の query key。結果は本文（検索条件・選んだ値・並び）だけで決まるので、
// キーは本文そのもの。ルートの allWorks / allGroups で、作品の状態が変わったときにまとめて無効化する。
// 作品ID一覧は作品一覧のキーの末尾に "ids" を足した形で、作品一覧と同じ無効化の対象になる。
export const LIBRARY_QUERY_KEYS = {
  allWorks: () => ["libraryWorks"] as const,
  works: (body: object) => ["libraryWorks", body] as const,
  workIds: (body: object) => ["libraryWorks", body, "ids"] as const,
  /** 条件のモーダルの件数（POST /library/works の limit: 0）。作品一覧と同じ無効化の対象になる */
  count: (body: object) => ["libraryWorks", body, "count"] as const,
  /** パレットの候補。作品・タグが変わると作品一覧と同じ無効化で取り直す */
  lookup: (q: string) => ["libraryWorks", { lookup: q }, "lookup"] as const,
  allGroups: () => ["libraryGroups"] as const,
  groups: (body: object) => ["libraryGroups", body] as const,
} as const;
