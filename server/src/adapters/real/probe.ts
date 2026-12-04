// 音声ファイルの再生時間プローブ。music-metadata（pure JS）でヘッダー解析し、
// (size, mtime) キーで SQLite にキャッシュする。失敗モードは判別可能な結果型で返す
// （0 や null への潰し込みはしない）。
import { statSync } from "node:fs";
import { parseFile } from "music-metadata";
import type { ProbeDurationResult } from "@mimimilli/shared";
import { errorMessage, probeResultFromCache } from "@mimimilli/shared";
import { audioProbeCache } from "./catalogSchema.ts";
import type { CatalogDb, Db } from "./db.ts";
import { getCategoryLogger } from "../../lib/logger.ts";
import { inClausePlaceholders, SQLITE_IN_CHUNK_SIZE } from "./workQuerySql.ts";

const scanLogger = getCategoryLogger("scan");

export interface ProbeCacheEntry {
  size: number;
  mtimeMs: number;
  durationSec: number | null;
}

export function fetchProbeCache(db: Db, paths: string[]): Map<string, ProbeCacheEntry> {
  const map = new Map<string, ProbeCacheEntry>();
  const uniquePaths = [...new Set(paths)];
  if (uniquePaths.length === 0) return map;

  for (let i = 0; i < uniquePaths.length; i += SQLITE_IN_CHUNK_SIZE) {
    const pathChunk = uniquePaths.slice(i, i + SQLITE_IN_CHUNK_SIZE);
    const rows = db.sqlite
      .query(
        `SELECT path, size, mtime_ms AS mtimeMs, duration_sec AS durationSec FROM main.audio_probe_cache WHERE path IN (${inClausePlaceholders(pathChunk.length)})`,
      )
      .all(...pathChunk) as Array<{
      path: string;
      size: number;
      mtimeMs: number;
      durationSec: number | null;
    }>;
    for (const row of rows) {
      map.set(row.path, row);
    }
  }
  return map;
}

/** OS のシステムコール由来のエラーか。Node 内部の ERR_* は errno も syscall も持たない。 */
export function isOsError(e: unknown): boolean {
  if (typeof e !== "object" || e === null) return false;
  const { errno, syscall } = e as NodeJS.ErrnoException;
  return typeof errno === "number" || typeof syscall === "string";
}

/**
 * 音声ファイルの再生時間を取得する。
 * @param cache 一括取得済みの probe cache。個別 SELECT は行わず、
 *              キャッシュの (size, mtimeMs) が一致しなければ parseFile して個別 INSERT する。
 */
export async function probeDurationSec(
  db: CatalogDb,
  filePath: string,
  cache: Map<string, ProbeCacheEntry>,
): Promise<ProbeDurationResult> {
  let stat;
  try {
    stat = statSync(filePath);
  } catch {
    return { kind: "missing" };
  }

  const size = stat.size;
  const mtimeMs = Math.floor(stat.mtimeMs);

  const cached = cache.get(filePath);
  if (cached && cached.size === size && cached.mtimeMs === mtimeMs) {
    return probeResultFromCache(cached);
  }

  let duration: number | null = null;
  try {
    const meta = await parseFile(filePath, { duration: true });
    duration = meta.format.duration ?? null;
  } catch (e) {
    // ファイル記述子枯渇は「このファイルの計測失敗」ではないため、呼び出し元へ伝播させる。
    const code = (e as NodeJS.ErrnoException).code;
    if (code === "EMFILE" || code === "ENFILE") throw e;
    scanLogger.warn(`再生時間を取得できません: ${filePath}`, {
      path: filePath,
      error: errorMessage(e),
    });
    // OS のエラー（読めなかった）は一時的とみなし、キャッシュせず次回計り直す。
    // 形式として解析できなかった失敗だけを非対応として焼き付ける。
    if (isOsError(e)) return { kind: "unprobed" };
  }

  const values = {
    path: filePath,
    size,
    mtimeMs,
    durationSec: duration,
  };
  db.insert(audioProbeCache)
    .values(values)
    .onConflictDoUpdate({ target: audioProbeCache.path, set: values })
    .run();
  if (duration !== null) return { kind: "resolved", durationSec: duration };
  return { kind: "unsupported" };
}
