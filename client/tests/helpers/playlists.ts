import type { Playlist } from "@mimimilli/shared";

export function buildPlaylist(overrides: Partial<Playlist> = {}): Playlist {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    name: "テスト",
    position: 0,
    pinned: false,
    hidden: false,
    createdAt: "2026-12-01T00:00:00.000Z",
    lastAddedAt: null,
    ...overrides,
  };
}
