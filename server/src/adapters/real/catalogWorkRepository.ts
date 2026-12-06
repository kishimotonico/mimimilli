import { join } from "node:path";
import { eq, inArray } from "drizzle-orm";
import {
  parseTag,
  probeResultFromCache,
  resolveTrackDurationSec,
  workPlacementOf,
  isWithinRoot,
  workspacePath,
} from "@mimimilli/shared";
import type {
  NormalizedTag,
  DlsiteState,
  IdentityConflict,
  InvalidMetaFile,
  UrlEntry,
  WorkRecord,
  WorkspacePath,
} from "@mimimilli/shared";
import { japaneseSortKey } from "../../core/japaneseSortKey.ts";
import type { Db } from "./db.ts";
import { chunk, SQLITE_IN_CHUNK_SIZE } from "./workQuerySql.ts";
import {
  audioProbeCache,
  identityConflicts,
  invalidMetaFiles,
  unreadablePaths,
  playlists as catalogPlaylists,
  scanState,
  tags,
  tracks as catalogTracks,
  workDlsite,
  workTags,
  works,
} from "./catalogSchema.ts";
import { defaultPlaylistOf, type CoverColumns } from "./workRowMapping.ts";

export class CatalogWorkRepository {
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  private replaceWorkTags(workId: string, tagNames: NormalizedTag[]): void {
    this.db.catalog.delete(workTags).where(eq(workTags.workId, workId)).run();
    for (const [position, name] of tagNames.entries()) {
      const parsed = parseTag(name);
      this.db.catalog
        .insert(tags)
        .values({
          name,
          searchKey: japaneseSortKey(name),
          valueSortKey: japaneseSortKey(parsed.kind === "annotated" ? parsed.value : name),
        })
        .onConflictDoNothing()
        .run();
      const tag = this.db.catalog.select().from(tags).where(eq(tags.name, name)).get();
      if (tag) {
        this.db.catalog
          .insert(workTags)
          .values({ workId, tagId: tag.id, position })
          .onConflictDoNothing()
          .run();
      }
    }
  }

  setDlsiteState(workId: string, state: DlsiteState): void {
    this.db.catalog
      .insert(workDlsite)
      .values({ workId, stateJson: JSON.stringify(state) })
      .onConflictDoUpdate({
        target: workDlsite.workId,
        set: { stateJson: JSON.stringify(state) },
      })
      .run();
  }

  replaceIdentityConflicts(diagnostics: IdentityConflict[]): void {
    this.db.catalog.delete(identityConflicts).run();
    for (const diagnostic of diagnostics) {
      for (const path of diagnostic.paths) {
        this.db.catalog.insert(identityConflicts).values({ workId: diagnostic.workId, path }).run();
      }
    }
  }

  replaceInvalidMetaFiles(files: InvalidMetaFile[]): void {
    this.db.catalog.delete(invalidMetaFiles).run();
    for (const file of files) {
      this.db.catalog.insert(invalidMetaFiles).values(file).onConflictDoNothing().run();
    }
  }

  replaceUnreadablePaths(paths: WorkspacePath[]): void {
    this.db.catalog.delete(unreadablePaths).run();
    for (const path of paths) {
      this.db.catalog.insert(unreadablePaths).values({ path }).onConflictDoNothing().run();
    }
  }

  listUnreadablePaths(): WorkspacePath[] {
    return this.db.catalog
      .select()
      .from(unreadablePaths)
      .orderBy(unreadablePaths.path)
      .all()
      .map((row) => workspacePath(row.path));
  }

  listInvalidMetaFiles(): InvalidMetaFile[] {
    return this.db.catalog
      .select()
      .from(invalidMetaFiles)
      .orderBy(invalidMetaFiles.path)
      .all() as InvalidMetaFile[];
  }

  removeInvalidMetaFile(path: string): void {
    this.db.catalog.delete(invalidMetaFiles).where(eq(invalidMetaFiles.path, path)).run();
  }

  listIdentityConflicts(): IdentityConflict[] {
    const rows = this.db.catalog
      .select()
      .from(identityConflicts)
      .orderBy(identityConflicts.workId, identityConflicts.path)
      .all();
    const grouped = new Map<string, WorkspacePath[]>();
    for (const row of rows) {
      const paths = grouped.get(row.workId) ?? [];
      paths.push(workspacePath(row.path));
      grouped.set(row.workId, paths);
    }
    return [...grouped].map(([workId, paths]) => ({ kind: "identity_conflict", workId, paths }));
  }

  syncTotalDurationSec(
    row: { id: string; totalDurationSec: number | null },
    liveTotalDurationSec: number | null,
  ): void {
    if (row.totalDurationSec === liveTotalDurationSec) return;
    this.db.catalog
      .update(works)
      .set({ totalDurationSec: liveTotalDurationSec })
      .where(eq(works.id, row.id))
      .run();
  }

  getWorkMetaPath(id: string): string | null {
    const row = this.db.catalog
      .select({ metaPath: works.metaPath })
      .from(works)
      .where(eq(works.id, id))
      .get();
    return row?.metaPath ?? null;
  }

  getWorkSourceLocation(id: string): { metaPath: string; physicalPath: string } | null {
    const row = this.db.catalog
      .select({ metaPath: works.metaPath, physicalPath: works.physicalPath })
      .from(works)
      .where(eq(works.id, id))
      .get();
    return row ?? null;
  }

  getWorkDeleteTarget(id: string): { metaPath: string } | null {
    const row = this.db.catalog
      .select({ id: works.id, metaPath: works.metaPath })
      .from(works)
      .where(eq(works.id, id))
      .get();
    return row ? { metaPath: row.metaPath } : null;
  }

  deleteWorkCatalog(id: string): boolean {
    const row = this.getWorkDeleteTarget(id);
    if (!row) return false;
    this.db.transaction(() => this.deleteWorkRows(id));
    return true;
  }

  private deleteWorkRows(id: string): void {
    this.db.catalog.delete(workTags).where(eq(workTags.workId, id)).run();
    this.db.catalog.delete(workDlsite).where(eq(workDlsite.workId, id)).run();
    this.db.catalog.delete(works).where(eq(works.id, id)).run();
  }

  /** 診断のpathはroot相対なので、rootが変わったら旧rootの行は意味を失う。 */
  clearDiagnostics(): void {
    this.db.transaction(() => {
      this.db.catalog.delete(identityConflicts).run();
      this.db.catalog.delete(invalidMetaFiles).run();
      this.db.catalog.delete(unreadablePaths).run();
    });
  }

  /** root の配下にない作品の行を関連行ごと削除し、削除した件数を返す。 */
  deleteWorksOutsideRoot(root: string): number {
    const outside = this.db.catalog
      .select({ id: works.id, physicalPath: works.physicalPath })
      .from(works)
      .all()
      .filter((row) => !isWithinRoot(row.physicalPath, root))
      .map((row) => row.id);
    if (outside.length === 0) return 0;
    this.db.transaction(() => {
      for (const id of outside) this.deleteWorkRows(id);
    });
    return outside.length;
  }

  upsertWorkCatalog(
    work: WorkRecord,
    options: {
      metaPath: string;
      revisions?: { sourceRevision: string; projectionRevision: string; mediaRevision: string };
      cover: CoverColumns;
    },
  ): void {
    const trackCount =
      defaultPlaylistOf({ id: work.id, defaultPlaylistId: work.defaultPlaylistId }, work.playlists)
        ?.tracks.length ?? 0;
    const { cover } = options;
    const values: typeof works.$inferInsert = {
      id: work.id,
      title: work.title,
      titleSortKey: japaneseSortKey(work.title),
      coverImage: cover.image,
      coverWidth: cover.dimensions?.width ?? null,
      coverHeight: cover.dimensions?.height ?? null,
      coverSourceSize: cover.source?.size ?? null,
      coverSourceMtimeMs: cover.source?.mtimeMs ?? null,
      defaultPlaylistId: work.defaultPlaylistId,
      createdAt: work.createdAt,
      status: work.status,
      physicalPath: work.physicalPath,
      metaPath: options.metaPath,
      totalDurationSec: work.totalDurationSec,
      trackCount,
      sourceRevision: options.revisions?.sourceRevision ?? null,
      projectionRevision: options.revisions?.projectionRevision ?? null,
      mediaRevision: options.revisions?.mediaRevision ?? null,
      verificationStatus: "verified",
      errorMessage: work.errorMessage,
      urlsJson: JSON.stringify(work.urls),
    };
    this.db.catalog
      .insert(works)
      .values(values)
      .onConflictDoUpdate({ target: works.id, set: values })
      .run();
    this.db.catalog.delete(catalogPlaylists).where(eq(catalogPlaylists.workId, work.id)).run();
    for (let playlistPosition = 0; playlistPosition < work.playlists.length; playlistPosition++) {
      const playlist = work.playlists[playlistPosition]!;
      this.db.catalog
        .insert(catalogPlaylists)
        .values({
          id: playlist.id,
          workId: work.id,
          position: playlistPosition,
          name: playlist.name,
        })
        .run();
      for (let trackPosition = 0; trackPosition < playlist.tracks.length; trackPosition++) {
        const track = playlist.tracks[trackPosition]!;
        this.db.catalog
          .insert(catalogTracks)
          .values({
            id: track.id,
            playlistId: playlist.id,
            workId: work.id,
            position: trackPosition,
            title: track.title,
            file: track.file,
            start: track.start,
            end: track.end,
          })
          .run();
      }
    }
    this.replaceWorkTags(work.id, work.tags);
    this.setDlsiteState(work.id, work.dlsite);
  }

  patchWorkCatalog(
    id: string,
    patch: {
      title?: string;
      tags?: NormalizedTag[];
      cover?: CoverColumns;
      urls?: UrlEntry[];
    },
  ): { metaPath: string } | null {
    const row = this.db.catalog.select().from(works).where(eq(works.id, id)).get();
    if (!row) return null;
    const set: Partial<typeof works.$inferInsert> = {};
    if (patch.title !== undefined) {
      set.title = patch.title;
      set.titleSortKey = japaneseSortKey(patch.title);
    }
    if (patch.cover !== undefined) {
      set.coverImage = patch.cover.image;
      set.coverWidth = patch.cover.dimensions?.width ?? null;
      set.coverHeight = patch.cover.dimensions?.height ?? null;
      set.coverSourceSize = patch.cover.source?.size ?? null;
      set.coverSourceMtimeMs = patch.cover.source?.mtimeMs ?? null;
    }
    if (patch.urls !== undefined) set.urlsJson = JSON.stringify(patch.urls);
    if (Object.keys(set).length > 0) {
      this.db.catalog.update(works).set(set).where(eq(works.id, id)).run();
    }
    if (patch.tags !== undefined) {
      this.replaceWorkTags(id, patch.tags);
    }
    return { metaPath: row.metaPath };
  }

  markWorkError(id: string, physicalPath: string, metaPath: string, errorMessage: string): boolean {
    return (
      this.db.catalog
        .update(works)
        .set({ status: "error", physicalPath, metaPath, errorMessage })
        .where(eq(works.id, id))
        .returning({ id: works.id })
        .get() !== undefined
    );
  }

  /** スキャンの判定を反映する。missingIds だけを missing にし、スキャン中に登録された作品など、それ以外には触れない。 */
  applyScanVerdict(input: {
    seenIds: string[];
    unverifiedIds: string[];
    missingIds: string[];
  }): void {
    const run = (sql: string, ids: string[]): void => this.runForIds(sql, ids);
    run(
      "UPDATE main.works SET verification_status = 'unverified' WHERE id IN (SELECT value FROM json_each(?))",
      input.unverifiedIds,
    );
    run(
      "UPDATE main.works SET verification_status = 'verified' " +
        "WHERE id IN (SELECT value FROM json_each(?)) AND verification_status <> 'unverified'",
      input.seenIds,
    );
    this.markWorksMissing(input.missingIds);
  }

  /** 指定した作品を missing にする（スキャンが見つからなかった作品と同じ扱い） */
  markWorksMissing(ids: string[]): void {
    this.runForIds(
      "UPDATE main.works SET status = 'missing', error_message = NULL, verification_status = 'verified' " +
        "WHERE id IN (SELECT value FROM json_each(?))",
      ids,
    );
  }

  private runForIds(sql: string, ids: string[]): void {
    if (ids.length === 0) return;
    this.db.sqlite.query(sql).run(JSON.stringify(ids));
  }

  countByStatus(status: string): number {
    const row = this.db.sqlite
      .query("SELECT COUNT(*) AS count FROM main.works WHERE status = ?")
      .get(status) as { count: number };
    return row.count;
  }

  getScanState(key: string): string | null {
    const row = this.db.catalog.select().from(scanState).where(eq(scanState.key, key)).get();
    return row?.value ?? null;
  }

  setScanState(key: string, value: string | null): void {
    this.db.catalog
      .insert(scanState)
      .values({ key, value })
      .onConflictDoUpdate({ target: scanState.key, set: { value } })
      .run();
  }

  resolveResumeTrackDuration(
    workId: string,
    playlistId: string,
    trackId: string,
  ): { durationSec: number | null } | null {
    const track = this.db.sqlite
      .query(`
        SELECT tracks.start, tracks.end, tracks.file,
               works.meta_path AS metaPath
        FROM main.playlists
        INNER JOIN main.tracks
          ON tracks.work_id = playlists.work_id
         AND tracks.playlist_id = playlists.id
        INNER JOIN main.works ON works.id = playlists.work_id
        WHERE playlists.work_id = ? AND playlists.id = ?
          AND tracks.work_id = ? AND tracks.id = ?
      `)
      .get(workId, playlistId, workId, trackId) as {
      start: number | null;
      end: number | null;
      file: string;
      metaPath: string;
    } | null;
    if (!track) return null;
    const cacheRow = this.db.catalog
      .select({ durationSec: audioProbeCache.durationSec })
      .from(audioProbeCache)
      .where(eq(audioProbeCache.path, join(workPlacementOf(track.metaPath).mediaRoot, track.file)))
      .get();
    const probe =
      track.end !== null ? ({ kind: "unprobed" } as const) : probeResultFromCache(cacheRow);
    const durationSec = resolveTrackDurationSec(
      { start: track.start ?? undefined, end: track.end ?? undefined },
      probe,
    );
    return { durationSec };
  }

  /** 指定した作品のうち、catalog に存在するもの。workExists と同じ定義 */
  existingWorkIds(ids: readonly string[]): Set<string> {
    const existing = new Set<string>();
    for (const idsChunk of chunk([...ids], SQLITE_IN_CHUNK_SIZE)) {
      for (const row of this.db.catalog
        .select({ id: works.id })
        .from(works)
        .where(inArray(works.id, idsChunk))
        .all()) {
        existing.add(row.id);
      }
    }
    return existing;
  }

  workExists(id: string): boolean {
    return (
      this.db.catalog.select({ id: works.id }).from(works).where(eq(works.id, id)).get() !==
      undefined
    );
  }
}
