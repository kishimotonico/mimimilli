import { inArray } from "drizzle-orm";
import type { ItemRef } from "@mimimilli/shared";
import type { PlaylistAdapter } from "../../adapter/playlist.ts";
import { tracks, works } from "./catalogSchema.ts";
import type { Db } from "./db.ts";
import type { PlaylistRepository } from "./playlistRepository.ts";
import { chunk, SQLITE_IN_CHUNK_SIZE } from "./workQuerySql.ts";

function itemRefsInCatalog(db: Db, refs: readonly ItemRef[]): boolean[] {
  const workIds = [...new Set(refs.map((ref) => ref.workId))];
  const knownWorks = new Set<string>();
  const knownTracks = new Set<string>();
  for (const ids of chunk(workIds, SQLITE_IN_CHUNK_SIZE)) {
    for (const row of db.catalog
      .select({ id: works.id })
      .from(works)
      .where(inArray(works.id, ids))
      .all()) {
      knownWorks.add(row.id);
    }
  }
  const trackWorkIds = [
    ...new Set(refs.flatMap((ref) => (ref.kind === "track" ? [ref.workId] : []))),
  ].filter((id) => knownWorks.has(id));
  for (const ids of chunk(trackWorkIds, SQLITE_IN_CHUNK_SIZE)) {
    for (const row of db.catalog
      .select({ workId: tracks.workId, id: tracks.id })
      .from(tracks)
      .where(inArray(tracks.workId, ids))
      .all()) {
      knownTracks.add(`${row.workId}\n${row.id}`);
    }
  }
  return refs.map((ref) =>
    ref.kind === "work"
      ? knownWorks.has(ref.workId)
      : knownTracks.has(`${ref.workId}\n${ref.trackId}`),
  );
}

export function createPlaylistMethods(deps: {
  db: Db;
  playlists: PlaylistRepository;
}): PlaylistAdapter {
  const { db, playlists } = deps;
  return {
    async listPlaylists() {
      return playlists.list();
    },
    async getPlaylist(id) {
      return playlists.get(id);
    },
    async createPlaylist(input) {
      return playlists.create(input);
    },
    async updatePlaylist(id, patch) {
      return playlists.update(id, patch);
    },
    async reorderPlaylists(ids) {
      return playlists.reorder(ids);
    },
    async deletePlaylist(id) {
      return playlists.delete(id);
    },
    async addPlaylistItems(id, refs, before, now) {
      return playlists.addItems(id, refs, before, now);
    },
    async movePlaylistItems(id, itemIds, before) {
      return playlists.moveItems(id, itemIds, before);
    },
    async removePlaylistItems(id, itemIds) {
      return playlists.removeItems(id, itemIds);
    },
    async itemRefsInCatalog(refs) {
      return itemRefsInCatalog(db, refs);
    },
  };
}
