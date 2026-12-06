import type { Work } from "@mimimilli/shared";
import type { Db } from "./db.ts";
import { chunk, inClausePlaceholders, SQLITE_IN_CHUNK_SIZE } from "./workQuerySql.ts";
import { selectList, SCAN_WORK_COLUMNS } from "./workRowColumns.ts";
import type { ScanWorkState } from "./workRowMapping.ts";

/**
 * スキャン用の行。壊れた行を直す側なので、行スキーマ（検証）には通さない（ADR-0047）。
 * SQL の生の値の型で、SCAN_WORK_COLUMNS と audioFileCount の過不足を型で確かめる
 */
interface ScanWorkRow {
  id: string;
  title: string;
  sourceRevision: string | null;
  projectionRevision: string | null;
  mediaRevision: string | null;
  status: Work["status"];
  physicalPath: string;
  metaPath: string;
  audioFileCount: number;
  coverImage: string | null;
  coverWidth: number | null;
  coverHeight: number | null;
  addedAt: string;
  bookmarked: number;
  lastPlayedAt: string | null;
  resumePlaylistId: string | null;
  resumeTrackId: string | null;
  resumeOffsetSec: number | null;
}

type KeysMatch<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;
const scanWorkRowKeysMatch: KeysMatch<
  keyof ScanWorkRow,
  keyof typeof SCAN_WORK_COLUMNS | "audioFileCount"
> = true;
void scanWorkRowKeysMatch;

const SCAN_WORK_SELECT = `
  SELECT
    ${selectList(SCAN_WORK_COLUMNS)},
    (SELECT COUNT(DISTINCT tracks.file) FROM main.tracks AS tracks WHERE tracks.work_id = works.id) AS audioFileCount
  FROM main.works AS works
  INNER JOIN user.work_states AS work_states ON work_states.work_id = works.id`;

function toScanWorkState(row: ScanWorkRow): ScanWorkState {
  return {
    title: row.title,
    metaPath: row.metaPath,
    sourceRevision: row.sourceRevision,
    projectionRevision: row.projectionRevision,
    mediaRevision: row.mediaRevision,
    status: row.status,
    physicalPath: row.physicalPath,
    audioFileCount: row.audioFileCount,
    addedAt: row.addedAt,
    bookmarked: row.bookmarked !== 0,
    lastPlayedAt: row.lastPlayedAt,
    cover: {
      image: row.coverImage,
      dimensions:
        row.coverWidth !== null && row.coverHeight !== null
          ? { width: row.coverWidth, height: row.coverHeight }
          : null,
    },
    resume:
      row.resumePlaylistId !== null && row.resumeTrackId !== null && row.resumeOffsetSec !== null
        ? {
            playlistId: row.resumePlaylistId,
            trackId: row.resumeTrackId,
            offsetSec: row.resumeOffsetSec,
          }
        : null,
  };
}

function toStateMap(rows: ScanWorkRow[]): Map<string, ScanWorkState> {
  return new Map(rows.map((row) => [row.id, toScanWorkState(row)]));
}

/** 全作品のスキャン状態。フルスキャンだけが使う */
export function getAllScanWorkStates(db: Db): Map<string, ScanWorkState> {
  return toStateMap(db.sqlite.query(SCAN_WORK_SELECT).all() as ScanWorkRow[]);
}

/** 指定した作品のスキャン状態。登録されていない ID は含まれない */
export function getScanWorkStates(db: Db, ids: readonly string[]): Map<string, ScanWorkState> {
  return toStateMap(
    chunk([...ids], SQLITE_IN_CHUNK_SIZE).flatMap(
      (idsChunk) =>
        db.sqlite
          .query(`${SCAN_WORK_SELECT} WHERE works.id IN (${inClausePlaceholders(idsChunk.length)})`)
          .all(...idsChunk) as ScanWorkRow[],
    ),
  );
}
