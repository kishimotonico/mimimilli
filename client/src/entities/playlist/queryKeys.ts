export const PLAYLIST_QUERY_KEYS = {
  /** 一覧・詳細・所属の判定をまとめて指す接頭辞 */
  all: () => ["playlists"] as const,
  list: () => ["playlists", "list"] as const,
  allDetails: () => ["playlists", "detail"] as const,
  detail: (id: string) => ["playlists", "detail", id] as const,
  containing: (target: unknown) => ["playlists", "containing", target] as const,
} as const;
