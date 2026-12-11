import { getTableName, type AnyColumn } from "drizzle-orm";
import { workDlsite, works } from "./catalogSchema.ts";
import { workStates } from "./userSchema.ts";

/** catalog 側（works・work_dlsite）の列。キーは行のプロパティ名 */
export const WORK_CATALOG_COLUMNS = {
  id: works.id,
  title: works.title,
  coverImage: works.coverImage,
  coverWidth: works.coverWidth,
  coverHeight: works.coverHeight,
  coverSourceSize: works.coverSourceSize,
  coverSourceMtimeMs: works.coverSourceMtimeMs,
  status: works.status,
  physicalPath: works.physicalPath,
  metaPath: works.metaPath,
  totalDurationSec: works.totalDurationSec,
  trackCount: works.trackCount,
  errorMessage: works.errorMessage,
  urlsJson: works.urlsJson,
  dlsiteStateJson: workDlsite.stateJson,
} satisfies Record<string, AnyColumn>;

export const WORK_USER_COLUMNS = {
  addedAt: workStates.addedAt,
  bookmarked: workStates.bookmarked,
  lastPlayedAt: workStates.lastPlayedAt,
  lastCompletedAt: workStates.lastCompletedAt,
} satisfies Record<string, AnyColumn>;

/** 作品の一覧・要約が読む列。キーが行のプロパティ名で、行スキーマ（workRowMapping.ts）と1対1に対応する */
export const WORK_ROW_COLUMNS = { ...WORK_CATALOG_COLUMNS, ...WORK_USER_COLUMNS };

export const WORK_DETAIL_COLUMNS = {
  ...WORK_ROW_COLUMNS,
  defaultVariantId: works.defaultVariantId,
  createdAt: works.createdAt,
  resumeVariantId: workStates.resumeVariantId,
  resumeTrackId: workStates.resumeTrackId,
  resumeOffsetSec: workStates.resumeOffsetSec,
} satisfies Record<string, AnyColumn>;

/** スキャンが既存作品について読む列（audioFileCount は相関サブクエリなので別に書く） */
export const SCAN_WORK_COLUMNS = {
  id: works.id,
  title: works.title,
  sourceRevision: works.sourceRevision,
  projectionRevision: works.projectionRevision,
  mediaRevision: works.mediaRevision,
  status: works.status,
  physicalPath: works.physicalPath,
  metaPath: works.metaPath,
  coverImage: works.coverImage,
  coverWidth: works.coverWidth,
  coverHeight: works.coverHeight,
  addedAt: workStates.addedAt,
  bookmarked: workStates.bookmarked,
  lastPlayedAt: workStates.lastPlayedAt,
  lastCompletedAt: workStates.lastCompletedAt,
  resumeVariantId: workStates.resumeVariantId,
  resumeTrackId: workStates.resumeTrackId,
  resumeOffsetSec: workStates.resumeOffsetSec,
} satisfies Record<string, AnyColumn>;

/** `<テーブル名>.<列名> AS <キー>` の並び。SQL 内のテーブル別名は Drizzle のテーブル名と同じにする */
export function selectList(columns: Record<string, AnyColumn>): string {
  return Object.entries(columns)
    .map(([key, column]) => `${getTableName(column.table)}.${column.name} AS ${key}`)
    .join(", ");
}
