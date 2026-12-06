import { join } from "node:path";
import {
  coverFieldsFromColumns,
  errorMessage,
  dlsiteStateSchema,
  emptyDlsiteState,
  extractCircleName,
  normalizedTagArraySchema,
  relativeToRoot,
  resolveTrackDuration,
  selectDefaultPlaylist,
  sumTrackDurations,
  toTrackDurationFields,
  toWorkListItemDlsite,
  urlEntrySchema,
  workPlacementOf,
  workSchema,
  workStatusSchema,
} from "@mimimilli/shared";
import type {
  ProbeDurationResult,
  ResolvedPlaylist,
  Work,
  WorkListItem,
  WorkPlacement,
  WorkSummary,
} from "@mimimilli/shared";
import { z } from "zod";
import { coverDtoFromColumns } from "./coverDto.ts";
import type {
  WORK_CATALOG_COLUMNS,
  WORK_DETAIL_COLUMNS,
  WORK_ROW_COLUMNS,
  WORK_USER_COLUMNS,
} from "./workRowColumns.ts";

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
  /** 寸法を測ったときの元ファイルの stat。dimensions と同時に null */
  source: { size: number; mtimeMs: number } | null;
}

export interface CoverLocation {
  id: string;
  placement: WorkPlacement;
  coverImage: string | null;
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

function jsonText<S extends z.ZodType>(schema: S) {
  return z
    .string()
    .transform((text, ctx): unknown => {
      try {
        return JSON.parse(text);
      } catch (error) {
        ctx.addIssue({ code: "custom", message: `JSON パースエラー: ${errorMessage(error)}` });
        return z.NEVER;
      }
    })
    .pipe(schema);
}

const placementOfMetaPath = z.string().transform((metaPath, ctx): WorkPlacement => {
  try {
    return workPlacementOf(metaPath);
  } catch (error) {
    ctx.addIssue({ code: "custom", message: errorMessage(error) });
    return z.NEVER;
  }
});

/** catalog 側の保存値の検証。WORK_CATALOG_COLUMNS と過不足があると型エラーになる */
const catalogWorkRowShape = {
  id: z.string(),
  title: z.string(),
  coverImage: z.string().nullable(),
  coverWidth: z.number().int().positive().nullable(),
  coverHeight: z.number().int().positive().nullable(),
  coverSourceSize: z.number().int().nonnegative().nullable(),
  coverSourceMtimeMs: z.number().nullable(),
  status: workStatusSchema,
  physicalPath: z.string(),
  metaPath: placementOfMetaPath,
  totalDurationSec: z.number().nullable(),
  trackCount: z.number().int().nonnegative(),
  errorMessage: z.string().nullable(),
  urlsJson: jsonText(z.array(urlEntrySchema)),
  dlsiteStateJson: jsonText(dlsiteStateSchema).nullable(),
  tags: normalizedTagArraySchema,
} satisfies Record<keyof typeof WORK_CATALOG_COLUMNS | "tags", z.ZodType>;

/** user 側の保存値の検証。WORK_USER_COLUMNS と過不足があると型エラーになる */
const userWorkRowShape = {
  addedAt: z.string(),
  bookmarked: z.number().transform((value) => value !== 0),
  lastPlayedAt: z.string().nullable(),
} satisfies Record<keyof typeof WORK_USER_COLUMNS, z.ZodType>;

const storedWorkRowShape = {
  ...catalogWorkRowShape,
  ...userWorkRowShape,
} satisfies Record<keyof typeof WORK_ROW_COLUMNS | "tags", z.ZodType>;

const storedWorkDetailShape = {
  ...storedWorkRowShape,
  defaultPlaylistId: z.string().nullable(),
  createdAt: z.string().nullable(),
  resumePlaylistId: z.string().nullable(),
  resumeTrackId: z.string().nullable(),
  resumeOffsetSec: z.number().nullable(),
  resumeResolved: z.number().transform((value) => value !== 0),
} satisfies Record<keyof typeof WORK_DETAIL_COLUMNS | "tags" | "resumeResolved", z.ZodType>;

type StoredWorkRowBase = z.output<z.ZodObject<typeof storedWorkRowShape>>;

function finishStoredRow<Row extends StoredWorkRowBase>({
  urlsJson,
  dlsiteStateJson,
  metaPath,
  ...row
}: Row) {
  return {
    ...row,
    urls: urlsJson,
    dlsite: dlsiteStateJson ?? emptyDlsiteState(),
    placement: metaPath,
  };
}

export const storedWorkRowSchema = z.object(storedWorkRowShape).transform(finishStoredRow);
export type StoredWorkRow = z.output<typeof storedWorkRowSchema>;

export const storedWorkDetailRowSchema = z.object(storedWorkDetailShape).transform(finishStoredRow);
export type StoredWorkDetailRow = z.output<typeof storedWorkDetailRowSchema>;

const rowIdSchema = z.object({ id: z.string() });

export function workRowIdOf(raw: unknown): string {
  const parsed = rowIdSchema.safeParse(raw);
  return parsed.success ? parsed.data.id : "(unknown)";
}

function withTags(raw: unknown, tags: readonly string[]): unknown {
  return typeof raw === "object" && raw !== null ? { ...raw, tags } : raw;
}

/** SQL の1行を読む。読めない行は PersistentDataError */
export function parseStoredWorkRow(raw: unknown, tags: readonly string[]): StoredWorkRow {
  return parseRecord(storedWorkRowSchema, withTags(raw, tags), "works", workRowIdOf(raw));
}

/** 保存値が読めるか。読めなければ理由（PersistentDataError のメッセージ）を返す */
export function workRowIntegrityError(raw: unknown, tags: readonly string[]): string | null {
  try {
    parseStoredWorkRow(raw, tags);
    return null;
  } catch (error) {
    if (error instanceof PersistentDataError) return error.message;
    throw error;
  }
}

export function parseStoredWorkDetailRow(
  raw: unknown,
  tags: readonly string[],
): StoredWorkDetailRow {
  return parseRecord(storedWorkDetailRowSchema, withTags(raw, tags), "works", workRowIdOf(raw));
}

/** 値一覧の1行。代表カバーは JSON の配列で、版は元ファイルの stat から導く */
export const groupValueRowsSchema = z.array(
  z.object({
    value: z.string(),
    sortKey: z.string(),
    lastAddedAt: z.string(),
    lastPlayedAt: z.string().nullable(),
    count: z.number().int().nonnegative(),
    durationSec: z.number(),
    coversJson: jsonText(
      z.array(
        z.object({
          workId: z.string(),
          image: z.string(),
          dimensions: z.object({
            width: z.number().int().positive(),
            height: z.number().int().positive(),
          }),
          sourceSize: z.number().int().nonnegative(),
          sourceMtimeMs: z.number(),
        }),
      ),
    ),
  }),
);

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

export function defaultPlaylistOf<P extends { id: string; tracks: unknown[] }>(
  row: { id: string; defaultPlaylistId: string | null },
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

export function toWorkSummary(row: StoredWorkRow): WorkSummary {
  return {
    id: row.id,
    title: row.title,
    cover: coverDtoFromColumns(row.id, row),
    status: row.status,
    placementKind: row.placement.kind,
    physicalPath: row.physicalPath,
    totalDurationSec: row.totalDurationSec,
    addedAt: row.addedAt,
    errorMessage: row.errorMessage,
    urls: row.urls,
    tags: row.tags,
    trackCount: row.trackCount,
    bookmarked: row.bookmarked,
    lastPlayedAt: row.lastPlayedAt,
    dlsite: row.dlsite,
  };
}

export function toWorkListItem(row: StoredWorkRow, root: string): WorkListItem {
  return {
    id: row.id,
    title: row.title,
    cover: coverDtoFromColumns(row.id, row),
    status: row.status,
    placementKind: row.placement.kind,
    totalDurationSec: row.totalDurationSec,
    trackCount: row.trackCount,
    bookmarked: row.bookmarked,
    lastPlayedAt: row.lastPlayedAt,
    circleName: extractCircleName(row.tags),
    relativePath: relativePathOfRow(row, root),
    dlsite: toWorkListItemDlsite(row.dlsite),
  };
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

export interface WorkDetailParts {
  row: StoredWorkDetailRow;
  rawPlaylists: RawPlaylistRow[];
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
  row: Pick<StoredWorkDetailRow, "id" | "defaultPlaylistId">,
  playlists: ResolvedPlaylist[],
): number | null {
  const defaultPlaylist = defaultPlaylistOf(row, playlists);
  const tracks = defaultPlaylist?.tracks ?? [];
  return sumTrackDurations(tracks);
}

export function rowToWork(
  row: StoredWorkDetailRow,
  rawPlaylists: RawPlaylistRow[],
  fileProbes: Map<string, ProbeDurationResult>,
  root: string,
  options?: { totalDurationFromCatalog?: boolean },
): Work {
  const { placement } = row;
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
  const { coverKind } = coverFieldsFromColumns(row.coverImage, row.coverWidth, row.coverHeight);
  return parseRecord(
    workSchema,
    {
      id: row.id,
      title: row.title,
      cover: coverDtoFromColumns(row.id, row),
      coverKind,
      coverImage: row.coverImage,
      status: row.status,
      placementKind: placement.kind,
      physicalPath: row.physicalPath,
      relativePath: relativePathOfRow(row, root),
      totalDurationSec,
      addedAt: row.addedAt,
      errorMessage: row.errorMessage,
      urls: row.urls,
      tags: row.tags,
      defaultPlaylistId: row.defaultPlaylistId,
      createdAt: row.createdAt,
      playlists,
      bookmarked: row.bookmarked,
      lastPlayedAt: row.lastPlayedAt,
      resume,
      dlsite: row.dlsite,
    },
    "works",
    row.id,
  );
}

export function resolveResume(
  row: Pick<
    StoredWorkDetailRow,
    "resumePlaylistId" | "resumeTrackId" | "resumeOffsetSec" | "resumeResolved"
  >,
  playlists: ResolvedPlaylist[],
): Work["resume"] {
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
