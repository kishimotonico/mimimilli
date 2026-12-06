import { coverFieldsFromColumns, type Cover } from "@mimimilli/shared";
import { deriveCoverVersion } from "../../adapter/media.ts";

export interface CoverSourceStat {
  size: number;
  mtimeMs: number;
}

export interface CoverColumnValues {
  coverImage: string | null;
  coverWidth: number | null;
  coverHeight: number | null;
  coverSourceSize: number | null;
  coverSourceMtimeMs: number | null;
}

export function coverSourceOf(row: CoverColumnValues): CoverSourceStat | null {
  return row.coverSourceSize === null || row.coverSourceMtimeMs === null
    ? null
    : { size: row.coverSourceSize, mtimeMs: row.coverSourceMtimeMs };
}

/** 保存された列だけから表示用カバーを作る。ファイルは見ない */
export function coverDtoFromColumns(workId: string, row: CoverColumnValues): Cover {
  const { cover } = coverFieldsFromColumns(row.coverImage, row.coverWidth, row.coverHeight);
  const source = coverSourceOf(row);
  if (cover === null || source === null) return null;
  return { ...cover, version: deriveCoverVersion(workId, undefined, source) };
}
