import { inArray } from "drizzle-orm";
import type { ItemRef } from "@mimimilli/shared";
import type { PlaylistAdapter } from "../../adapter/playlist.ts";
import { NotConfiguredError } from "../../errors.ts";
import { keepFoundRefs } from "../../core/playlistOrder.ts";
import { toPlaylistContents } from "../../core/playlistContents.ts";
import { tracks, works } from "./catalogSchema.ts";
import type { Db } from "./db.ts";
import type { PlaylistRepository } from "./playlistRepository.ts";
import type { WorkQueryRepository } from "./workQueryRepository.ts";
import { readWorksFromCatalog } from "./workRefresh.ts";
import { chunk, SQLITE_IN_CHUNK_SIZE } from "./workQuerySql.ts";

/** 参照ごとに、catalog に作品の行（トラックの参照はその作品のトラックの行）があるか。status は問わない */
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
  query: WorkQueryRepository;
  playlists: PlaylistRepository;
  requireRoot: () => string;
}): PlaylistAdapter {
  const { db, query, playlists, requireRoot } = deps;
  /** ルートが無ければ catalog は空と同じで、項目は unknown_work になる */
  const optionalRoot = (): string | null => {
    try {
      return requireRoot();
    } catch (error) {
      if (error instanceof NotConfiguredError) return null;
      throw error;
    }
  };
  return {
    async listPlaylists() {
      return playlists.list();
    },
    async getPlaylist(id) {
      const detail = playlists.get(id);
      if (!detail) return null;
      return toPlaylistContents(detail, (workIds) => {
        const root = optionalRoot();
        return root === null ? new Map() : readWorksFromCatalog(query, workIds, root, "playlist");
      });
    },
    async createPlaylist(name, refs, now) {
      const found = keepFoundRefs(refs, itemRefsInCatalog(db, refs));
      return {
        playlist: playlists.create(name, found.refs, now),
        skippedCount: found.skippedCount,
      };
    },
    async restorePlaylist(snapshot) {
      return playlists.restore(snapshot);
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
      const found = keepFoundRefs(refs, itemRefsInCatalog(db, refs));
      const result = playlists.addItems(id, found.refs, before, now);
      return "ok" in result
        ? { ok: { itemIds: result.ok.itemIds, skippedCount: found.skippedCount } }
        : result;
    },
    async restorePlaylistItems(id, removed) {
      return playlists.restoreItems(id, removed);
    },
    async movePlaylistItems(id, itemIds, before) {
      return playlists.moveItems(id, itemIds, before);
    },
    async countPlaylistsContaining(workIds) {
      return playlists.countContaining(workIds);
    },
    async removePlaylistItems(id, itemIds) {
      return playlists.removeItems(id, itemIds);
    },
  };
}
