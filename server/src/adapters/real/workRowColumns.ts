import { getTableName, type AnyColumn } from "drizzle-orm";
import { workDlsite, works } from "./catalogSchema.ts";
import { workStates } from "./userSchema.ts";

/** catalog 側（works・work_dlsite）の保存値の列。integrity_error の検証はこの列だけを読む */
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
} satisfies Record<string, AnyColumn>;

/** 作品の一覧・要約が読む列。キーが行のプロパティ名で、行スキーマ（workRowMapping.ts）と1対1に対応する */
export const WORK_ROW_COLUMNS = { ...WORK_CATALOG_COLUMNS, ...WORK_USER_COLUMNS };

export const WORK_DETAIL_COLUMNS = {
  ...WORK_ROW_COLUMNS,
  defaultPlaylistId: works.defaultPlaylistId,
  createdAt: works.createdAt,
  resumePlaylistId: workStates.resumePlaylistId,
  resumeTrackId: workStates.resumeTrackId,
  resumeOffsetSec: workStates.resumeOffsetSec,
} satisfies Record<string, AnyColumn>;

/** `<テーブル名>.<列名> AS <キー>` の並び。SQL 内のテーブル別名は Drizzle のテーブル名と同じにする */
export function selectList(columns: Record<string, AnyColumn>): string {
  return Object.entries(columns)
    .map(([key, column]) => `${getTableName(column.table)}.${column.name} AS ${key}`)
    .join(", ");
}
