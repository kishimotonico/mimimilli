import type { Playlist, PlaylistDetail, PlaylistItem } from "@mimimilli/shared";
import type { PlaylistAdapter } from "../../adapter/playlist.ts";
import {
  insertItems,
  moveItems,
  playlistFlags,
  playlistInsertion,
  playlistReorder,
  removeItems,
} from "../../core/playlistOrder.ts";
import { buildFullWorkFromState } from "./playback.ts";
import type { FixtureState } from "./state.ts";

export function createPlaylistMethods(state: FixtureState): PlaylistAdapter {
  const find = (id: string) => state.playlists.find((row) => row.id === id);
  const sorted = (): Playlist[] =>
    [...state.playlists].sort((a, b) => a.position - b.position).map((row) => ({ ...row }));
  const itemsOf = (id: string): PlaylistItem[] => state.playlistItems.get(id) ?? [];
  const detail = (row: Playlist): PlaylistDetail => ({
    ...row,
    items: itemsOf(row.id).map((item) => ({ ...item })),
  });
  const setItems = (id: string, order: readonly string[], items: readonly PlaylistItem[]) => {
    const byId = new Map(items.map((item) => [item.id, item]));
    state.playlistItems.set(
      id,
      order.map((itemId) => byId.get(itemId)!),
    );
  };

  return {
    async listPlaylists() {
      return sorted();
    },

    async getPlaylist(id) {
      const row = find(id);
      return row ? detail(row) : null;
    },

    async createPlaylist(input) {
      if (find(input.id)) return null;
      const { at, shift } = playlistInsertion(
        state.playlists.map((row) => row.position),
        input.position,
      );
      if (shift) for (const row of state.playlists) if (row.position >= at) row.position += 1;
      const row: Playlist = {
        id: input.id,
        name: input.name,
        position: at,
        pinned: input.pinned,
        hidden: input.hidden,
        createdAt: input.createdAt,
        lastAddedAt: input.lastAddedAt,
      };
      state.playlists.push(row);
      state.playlistItems.set(
        input.id,
        input.items.map((ref) => ({ id: crypto.randomUUID(), ref, addedAt: input.createdAt })),
      );
      return detail(row);
    },

    async updatePlaylist(id, patch) {
      const row = find(id);
      if (!row) return null;
      const flags = playlistFlags(row, patch);
      if ("error" in flags) return flags;
      Object.assign(row, patch.name === undefined ? {} : { name: patch.name }, flags);
      return { row: { ...row } };
    },

    async reorderPlaylists(ids) {
      const positions = playlistReorder(
        state.playlists.map((row) => row.id),
        ids,
      );
      if (!positions) return null;
      for (const row of state.playlists) row.position = positions.get(row.id)!;
      return sorted();
    },

    async deletePlaylist(id) {
      const row = find(id);
      if (!row) return null;
      const items = itemsOf(id);
      state.playlists = state.playlists.filter((candidate) => candidate.id !== id);
      state.playlistItems.delete(id);
      return {
        id: row.id,
        name: row.name,
        position: row.position,
        pinned: row.pinned,
        hidden: row.hidden,
        lastAddedAt: row.lastAddedAt,
        items: items.map((item) => item.ref),
      };
    },

    async addPlaylistItems(id, refs, before, now) {
      const row = find(id);
      if (!row) return { error: "playlist_not_found" };
      const items = itemsOf(id);
      const added = refs.map((ref) => ({ id: crypto.randomUUID(), ref, addedAt: now }));
      const placed = insertItems(
        items.map((item) => item.id),
        added.map((item) => item.id),
        before,
      );
      if ("error" in placed) return placed;
      setItems(id, placed.order, [...items, ...added]);
      if (added.length > 0) row.lastAddedAt = now;
      return { ok: { itemIds: added.map((item) => item.id) } };
    },

    async movePlaylistItems(id, itemIds, before) {
      if (!find(id)) return { error: "playlist_not_found" };
      const items = itemsOf(id);
      const placed = moveItems(
        items.map((item) => item.id),
        itemIds,
        before,
      );
      if ("error" in placed) return placed;
      setItems(id, placed.order, items);
      return { ok: null };
    },

    async removePlaylistItems(id, itemIds) {
      if (!find(id)) return null;
      const items = itemsOf(id);
      const { order, removed } = removeItems(
        items.map((item) => item.id),
        itemIds,
      );
      setItems(id, order, items);
      const byId = new Map(items.map((item) => [item.id, item]));
      return {
        removed: removed.map((item) => ({ ...item, ref: byId.get(item.id)!.ref })),
      };
    },

    async itemRefsInCatalog(refs) {
      const trackIds = new Map<string, Set<string> | null>();
      const tracksOf = (workId: string): Set<string> | null => {
        if (!trackIds.has(workId)) {
          const record = state.works.find((work) => work.id === workId);
          trackIds.set(
            workId,
            record
              ? new Set(
                  buildFullWorkFromState(state, record).variants.flatMap((variant) =>
                    variant.tracks.map((track) => track.id),
                  ),
                )
              : null,
          );
        }
        return trackIds.get(workId)!;
      };
      return refs.map((ref) => {
        const tracks = tracksOf(ref.workId);
        return tracks !== null && (ref.kind === "work" || tracks.has(ref.trackId));
      });
    },
  };
}
