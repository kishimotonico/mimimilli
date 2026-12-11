import type { ItemRef, Playlist, PlaylistDetail, PlaylistItem } from "@mimimilli/shared";
import type { PlaylistAdapter } from "../../adapter/playlist.ts";
import {
  insertItems,
  keepFoundRefs,
  moveItems,
  playlistFlags,
  playlistInsertion,
  playlistReorder,
  removeItems,
  restoreItems,
} from "../../core/playlistOrder.ts";
import { toPlaylistContents } from "../../core/playlistContents.ts";
import { buildFullWorkFromState, readFixtureWorks } from "./playback.ts";
import type { FixtureState } from "./state.ts";

/** real と同じく、catalog にある作品（データ不整合で一覧から除いたものも含む）とそのトラックを見る。status は問わない */
function itemRefsInCatalog(state: FixtureState, refs: readonly ItemRef[]): boolean[] {
  const skipped = new Set(state.dataIntegrityWarning?.skippedWorkIds ?? []);
  const trackIds = new Map<string, Set<string>>();
  const tracksOf = (workId: string): Set<string> | null => {
    const cached = trackIds.get(workId);
    if (cached) return cached;
    const record = state.works.find((work) => work.id === workId);
    if (!record) return skipped.has(workId) ? new Set() : null;
    const ids = new Set(
      buildFullWorkFromState(state, record).variants.flatMap((variant) =>
        variant.tracks.map((track) => track.id),
      ),
    );
    trackIds.set(workId, ids);
    return ids;
  };
  return refs.map((ref) => {
    const tracks = tracksOf(ref.workId);
    return tracks !== null && (ref.kind === "work" || tracks.has(ref.trackId));
  });
}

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
  const anyItemExists = (ids: readonly string[]) => {
    const wanted = new Set(ids);
    return [...state.playlistItems.values()].some((items) =>
      items.some((item) => wanted.has(item.id)),
    );
  };
  const insertRow = (row: Omit<Playlist, "position"> & { position: number | undefined }) => {
    const { at, shift } = playlistInsertion(
      state.playlists.map((existing) => existing.position),
      row.position,
    );
    if (shift)
      for (const existing of state.playlists) if (existing.position >= at) existing.position += 1;
    const created = { ...row, position: at };
    state.playlists.push(created);
    return created;
  };

  return {
    async listPlaylists() {
      return sorted();
    },

    async getPlaylist(id) {
      const row = find(id);
      return row ? toPlaylistContents(detail(row), readFixtureWorks(state)) : null;
    },

    async createPlaylist(name, refs, now) {
      const found = keepFoundRefs(refs, itemRefsInCatalog(state, refs));
      const row = insertRow({
        id: crypto.randomUUID(),
        name,
        position: undefined,
        pinned: false,
        hidden: false,
        createdAt: now,
        lastAddedAt: found.refs.length > 0 ? now : null,
      });
      state.playlistItems.set(
        row.id,
        found.refs.map((ref) => ({ id: crypto.randomUUID(), ref, addedAt: now })),
      );
      return { playlist: detail(row), skippedCount: found.skippedCount };
    },

    async restorePlaylist(snapshot) {
      if (find(snapshot.id)) return { error: "playlist_exists" };
      if (anyItemExists(snapshot.items.map((item) => item.id))) return { error: "item_exists" };
      const { items, ...fields } = snapshot;
      const row = insertRow(fields);
      state.playlistItems.set(
        row.id,
        items.map((item) => ({ ...item })),
      );
      return { ok: detail(row) };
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
      return { ...row, items: items.map((item) => ({ ...item })) };
    },

    async addPlaylistItems(id, refs, before, now) {
      const row = find(id);
      if (!row) return { error: "playlist_not_found" };
      const found = keepFoundRefs(refs, itemRefsInCatalog(state, refs));
      const items = itemsOf(id);
      const added = found.refs.map((ref) => ({ id: crypto.randomUUID(), ref, addedAt: now }));
      const placed = insertItems(
        items.map((item) => item.id),
        added.map((item) => item.id),
        before,
      );
      if ("error" in placed) return placed;
      setItems(id, placed.order, [...items, ...added]);
      if (added.length > 0) row.lastAddedAt = now;
      return {
        ok: { itemIds: added.map((item) => item.id), skippedCount: found.skippedCount },
      };
    },

    async restorePlaylistItems(id, removed) {
      if (!find(id)) return { error: "playlist_not_found" };
      const items = itemsOf(id);
      const placed = restoreItems(
        items.map((item) => item.id),
        removed,
      );
      if ("error" in placed) return placed;
      if (anyItemExists(removed.map((item) => item.id))) return { error: "item_exists" };
      setItems(id, placed.order, [
        ...items,
        ...removed.map(({ id: itemId, ref, addedAt }) => ({ id: itemId, ref, addedAt })),
      ]);
      return { ok: null };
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

    async countPlaylistsContaining(workIds) {
      const wanted = new Set(workIds);
      return [...state.playlistItems.values()].filter((items) =>
        items.some((item) => wanted.has(item.ref.workId)),
      ).length;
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
        removed: removed.map(({ id: itemId, before }) => ({ ...byId.get(itemId)!, before })),
      };
    },
  };
}
