import { join } from "node:path";
import {
  errorMessage,
  coverFieldsFromColumns,
  dlsiteStateSchema,
  emptyDlsiteState,
  extractCircleName,
  relativeToRoot,
  resolveTrackDuration,
  selectDefaultPlaylist,
  sumTrackDurations,
  toTrackDurationFields,
  toWorkListItemDlsite,
  workListItemSchema,
  workPlacementOf,
  workSchema,
  workSummarySchema,
} from "@mimimilli/shared";
import type {
  DlsiteState,
  ProbeDurationResult,
  ResolvedPlaylist,
  Work,
  WorkListItem,
  WorkPlacement,
  WorkSummary,
} from "@mimimilli/shared";
import { z } from "zod";
import { works } from "./catalogSchema.ts";
import type { workStates } from "./userSchema.ts";
import { coverDtoFromColumns } from "./coverDto.ts";

export type CatalogWorkRow = typeof works.$inferSelect;
export type WorkStateRow = typeof workStates.$inferSelect;
export type WorkRow = CatalogWorkRow & WorkStateRow & { resumeResolved: boolean };
export type RawWorkRow = Omit<WorkRow, "bookmarked" | "resumeResolved"> & {
  bookmarked: number;
  resumeResolved: number;
};

export type SummaryRow = Pick<
  WorkRow,
  | "id"
  | "title"
  | "coverImage"
  | "coverWidth"
  | "coverHeight"
  | "status"
  | "physicalPath"
  | "metaPath"
  | "totalDurationSec"
  | "addedAt"
  | "errorMessage"
  | "urlsJson"
  | "trackCount"
  | "bookmarked"
  | "lastPlayedAt"
>;

export type RawSummaryListRow = Omit<SummaryRow, "bookmarked"> & {
  bookmarked: number;
  dlsiteStateJson: string | null;
};

export type RawWorkListRow = {
  id: string;
  title: string;
  coverImage: string | null;
  coverWidth: number | null;
  coverHeight: number | null;
  status: WorkSummary["status"];
  totalDurationSec: number | null;
  trackCount: number;
  physicalPath: string;
  metaPath: string;
  bookmarked: number;
  lastPlayedAt: string | null;
  addedAt: string;
  errorMessage: string | null;
  urlsJson: string;
  dlsiteStateJson: string | null;
};

export interface ScanWorkState {
  title: string;
  metaPath: string;
  sourceRevision: string | null;
  projectionRevision: string | null;
  mediaRevision: string | null;
  status: Work["status"];
  physicalPath: string;
  audioFileCount: number;
  addedAt: string;
  bookmarked: boolean;
  lastPlayedAt: string | null;
  resume: Work["resume"];
  cover: CoverColumns;
}

export interface CoverColumns {
  image: string | null;
  dimensions: { width: number; height: number } | null;
}

export interface CoverLocation {
  id: string;
  placement: WorkPlacement;
  coverImage: string | null;
}

export interface GroupValueRow {
  value: string;
  sortKey: string;
  lastAddedAt: string;
  lastPlayedAt: string | null;
  count: number;
  durationSec: number;
  coversJson: string;
}

export interface WorkDetailParts {
  row: WorkRow;
  rawPlaylists: RawPlaylistRow[];
  tagNames: string[];
  dlsite: DlsiteState;
}

export class PersistentDataError extends Error {
  constructor(table: string, recordId: string | number, detail: string) {
    super(`SQLite の ${table} レコード "${recordId}" が不正です: ${detail}`);
    this.name = "PersistentDataError";
  }
}

export interface SummaryLoadSkip {
  workId: string;
  reason: string;
}

export interface ListSummariesResult {
  summaries: WorkSummary[];
  skipped: SummaryLoadSkip[];
  /** coverImage はあるが寸法未計測で cover: null に潰れた作品のID */
  unmeasuredCovers: string[];
  placements: ReadonlyMap<string, WorkPlacement>;
}

export function parseJsonField(
  raw: string,
  table: string,
  recordId: string | number,
  field: string,
): unknown {
  try {
    return JSON.parse(raw);
  } catch (error) {
    const message = errorMessage(error);
    throw new PersistentDataError(table, recordId, `${field}: JSON パースエラー: ${message}`);
  }
}

export function parseRecord<T>(
  schema: z.ZodType<T>,
  value: unknown,
  table: string,
  recordId: string | number,
): T {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const detail = result.error.issues
    .map((issue) => `${issue.path.join(".") || "(record)"}: ${issue.message}`)
    .join("; ");
  throw new PersistentDataError(table, recordId, detail);
}

/** 行の physical_path を root 相対へ変える。root 配下でない行は不正な行として扱う */
function relativePathOfRow(
  row: { id: string; physicalPath: string },
  root: string,
): ReturnType<typeof relativeToRoot> {
  try {
    return relativeToRoot(row.physicalPath, root);
  } catch (error) {
    throw new PersistentDataError(
      "works",
      row.id,
      `physical_path: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

export function coverColumnsFromWork(work: Pick<Work, "cover" | "coverImage">): CoverColumns {
  return {
    image: work.coverImage,
    dimensions: work.cover?.dimensions ?? null,
  };
}

export function defaultPlaylistOf<P extends { id: string; tracks: unknown[] }>(
  row: Pick<CatalogWorkRow, "id" | "defaultPlaylistId">,
  playlists: P[],
): P | null {
  const playlist = selectDefaultPlaylist(playlists, row.defaultPlaylistId);
  if (row.defaultPlaylistId && !playlist) {
    throw new PersistentDataError(
      "works",
      row.id,
      `defaultPlaylistId: playlists に "${row.defaultPlaylistId}" がありません`,
    );
  }
  return playlist;
}

/** 保存された行が読めるかを検証し、読めたら要約を返す。読めない行は PersistentDataError */
export function validateWorkRow(
  row: SummaryRow,
  tagNames: string[],
  dlsite: DlsiteState,
): WorkSummary {
  return parseRecord(
    workSummarySchema,
    {
      id: row.id,
      title: row.title,
      cover: coverDtoFromColumns(
        row.id,
        workPlacementOf(row.metaPath),
        row.coverImage,
        row.coverWidth,
        row.coverHeight,
      ),
      status: row.status,
      placementKind: workPlacementOf(row.metaPath).kind,
      physicalPath: row.physicalPath,
      totalDurationSec: row.totalDurationSec,
      addedAt: row.addedAt,
      errorMessage: row.errorMessage,
      urls: parseJsonField(row.urlsJson, "works", row.id, "urls_json"),
      tags: tagNames,
      trackCount: row.trackCount,
      bookmarked: row.bookmarked,
      lastPlayedAt: row.lastPlayedAt,
      dlsite,
    },
    "works",
    row.id,
  );
}

export function rowToWorkListItem(
  row: RawWorkListRow,
  tagNames: string[],
  dlsite: DlsiteState,
  root: string,
): WorkListItem {
  validateWorkRow({ ...row, bookmarked: row.bookmarked !== 0 }, tagNames, dlsite);
  return parseRecord(
    workListItemSchema,
    {
      id: row.id,
      title: row.title,
      cover: coverDtoFromColumns(
        row.id,
        workPlacementOf(row.metaPath),
        row.coverImage,
        row.coverWidth,
        row.coverHeight,
      ),
      status: row.status,
      placementKind: workPlacementOf(row.metaPath).kind,
      totalDurationSec: row.totalDurationSec,
      trackCount: row.trackCount,
      bookmarked: row.bookmarked !== 0,
      lastPlayedAt: row.lastPlayedAt,
      circleName: extractCircleName(tagNames),
      relativePath: relativePathOfRow(row, root),
      dlsite: toWorkListItemDlsite(dlsite),
    },
    "works",
    row.id,
  );
}

export interface RawPlaylistRow {
  id: string;
  name: string;
  position: number;
  tracks: Array<{
    id: string;
    title: string;
    file: string;
    start: number | null;
    end: number | null;
    position: number;
  }>;
}

export function rowsToPlaylists(rows: RawPlaylistRow[]): ResolvedPlaylist[] {
  return rows.map((playlist) => ({
    id: playlist.id,
    name: playlist.name,
    tracks: playlist.tracks.map((track) => ({
      id: track.id,
      title: track.title,
      file: track.file,
      ...(track.start === null ? {} : { start: track.start }),
      ...(track.end === null ? {} : { end: track.end }),
      durationSec: null,
      durationKind: "unprobed",
    })),
  }));
}

export function sumDefaultPlaylistDuration(
  row: WorkRow,
  playlists: ResolvedPlaylist[],
): number | null {
  const defaultPlaylist = defaultPlaylistOf(row, playlists);
  const tracks = defaultPlaylist?.tracks ?? [];
  return sumTrackDurations(tracks);
}

export function rowToWork(
  row: WorkRow,
  rawPlaylists: RawPlaylistRow[],
  tagNames: string[],
  dlsite: DlsiteState,
  fileProbes: Map<string, ProbeDurationResult>,
  root: string,
  options?: { totalDurationFromCatalog?: boolean },
): Work {
  const placement = workPlacementOf(row.metaPath);
  const playlists: ResolvedPlaylist[] = rowsToPlaylists(rawPlaylists).map((playlist) => ({
    id: playlist.id,
    name: playlist.name,
    tracks: playlist.tracks.map((track) => {
      const probe = fileProbes.get(join(placement.mediaRoot, track.file)) ?? {
        kind: "unprobed",
      };
      return { ...track, ...toTrackDurationFields(resolveTrackDuration(track, probe)) };
    }),
  }));
  const resume = resolveResume(row, playlists);
  defaultPlaylistOf(row, playlists);
  const totalDurationSec = options?.totalDurationFromCatalog
    ? row.totalDurationSec
    : sumDefaultPlaylistDuration(row, playlists);
  const coverFields = coverFieldsFromColumns(row.coverImage, row.coverWidth, row.coverHeight);
  const cover = coverDtoFromColumns(
    row.id,
    placement,
    row.coverImage,
    row.coverWidth,
    row.coverHeight,
  );
  return parseRecord(
    workSchema,
    {
      id: row.id,
      title: row.title,
      cover,
      coverKind: coverFields.coverKind,
      coverImage: coverFields.coverImage,
      status: row.status,
      placementKind: placement.kind,
      physicalPath: row.physicalPath,
      relativePath: relativePathOfRow(row, root),
      totalDurationSec,
      addedAt: row.addedAt,
      errorMessage: row.errorMessage,
      urls: parseJsonField(row.urlsJson, "works", row.id, "urls_json"),
      tags: tagNames,
      defaultPlaylistId: row.defaultPlaylistId,
      createdAt: row.createdAt,
      playlists,
      bookmarked: row.bookmarked,
      lastPlayedAt: row.lastPlayedAt,
      resume,
      dlsite,
    },
    "works",
    row.id,
  );
}

export function resolveResume(row: WorkRow, playlists: ResolvedPlaylist[]): Work["resume"] {
  const { resumePlaylistId: playlistId, resumeTrackId: trackId, resumeOffsetSec: offsetSec } = row;
  if (!row.resumeResolved || playlistId === null || trackId === null || offsetSec === null) {
    return null;
  }
  const playlist = playlists.find((candidate) => candidate.id === playlistId);
  const track = playlist?.tracks.find((candidate) => candidate.id === trackId);
  if (!track || offsetSec < 0) return null;
  if (track.durationSec !== null && offsetSec > track.durationSec) return null;
  return { playlistId, trackId, offsetSec };
}

export function parseDlsiteStateJson(workId: string, stateJson: string | null): DlsiteState {
  if (stateJson === null) return emptyDlsiteState();
  return parseRecord(
    dlsiteStateSchema,
    parseJsonField(stateJson, "work_dlsite", workId, "state_json"),
    "work_dlsite",
    workId,
  );
}

export function mapRawWorkRows(rows: RawWorkRow[]): WorkRow[] {
  return rows.map((row) => ({
    ...row,
    bookmarked: row.bookmarked !== 0,
    resumeResolved: row.resumeResolved !== 0,
  }));
}
