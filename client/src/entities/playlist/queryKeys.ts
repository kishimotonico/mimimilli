export const PLAYLIST_QUERY_KEYS = {
  all: () => ["playlists"] as const,
  detail: (id: string) => ["playlists", "detail", id] as const,
} as const;
