import type { Work, WorkExpansion, WorkExpansionRequest } from "@mimimilli/shared";
import { expandRequestedWorks } from "../../core/workExpansion.ts";
import { getCategoryLogger } from "../../lib/logger.ts";
import type { CatalogWorkRepository } from "./catalogWorkRepository.ts";
import { logDataIntegritySkips } from "./dataIntegrity.ts";
import type { WorkQueryRepository } from "./workQueryRepository.ts";
import { cachedFileProbeMap, liveFileProbeMap, trackFilePaths } from "./workProbe.ts";
import { PersistentDataError, rowToWork } from "./workRowMapping.ts";
import type { Db } from "./db.ts";

const expansionLogger = getCategoryLogger("scan");

export function getWorkFromCatalog(
  query: WorkQueryRepository,
  id: string,
  root: string,
): Work | null {
  const detail = query.fetchWorkDetail(id);
  if (!detail) return null;
  const probes = cachedFileProbeMap(detail.row.placement, detail.rawVariants, (paths) =>
    query.fetchProbeCache(paths),
  );
  return rowToWork(detail.row, detail.rawVariants, probes, root, {
    totalDurationFromCatalog: true,
  });
}

/**
 * 作品をまとめて catalog から読む（保存済みのプローブ結果で長さを解決する）。
 * 問い合わせは作品を回さない。詳細・タグ・構成は作品900件ごとに1回ずつ、プローブ結果はファイルパス900件ごとに1回。
 * 保存値が読めない作品は結果に入れず、全体は落とさない
 */
export function readWorksFromCatalog(
  query: WorkQueryRepository,
  workIds: readonly string[],
  root: string,
  context: string,
): Map<string, Work> {
  const { details, skipped } = query.fetchWorkDetails(workIds);
  const probeCache = query.fetchProbeCache(
    [...details.values()].flatMap((detail) =>
      trackFilePaths(detail.row.placement, detail.rawVariants),
    ),
  );
  const works = new Map<string, Work>();
  for (const [id, detail] of details) {
    try {
      const probes = cachedFileProbeMap(detail.row.placement, detail.rawVariants, () => probeCache);
      works.set(
        id,
        rowToWork(detail.row, detail.rawVariants, probes, root, { totalDurationFromCatalog: true }),
      );
    } catch (error) {
      if (!(error instanceof PersistentDataError)) throw error;
      skipped.push({ workId: id, reason: error.message });
    }
  }
  logDataIntegritySkips(expansionLogger, context, skipped);
  return works;
}

/** キューへ入れる作品を catalog から展開する */
export function expandWorksFromCatalog(
  query: WorkQueryRepository,
  requests: WorkExpansionRequest["works"],
  root: string,
): WorkExpansion[] {
  return expandRequestedWorks(requests, (workIds) =>
    readWorksFromCatalog(query, workIds, root, "expansion"),
  );
}

export async function resolveWorkWithLiveProbe(
  db: Db,
  query: WorkQueryRepository,
  catalog: CatalogWorkRepository,
  detail: NonNullable<ReturnType<WorkQueryRepository["fetchWorkDetail"]>>,
  root: string,
): Promise<Work> {
  const liveProbes = await liveFileProbeMap(db, detail.row.placement, detail.rawVariants, (paths) =>
    query.fetchProbeCache(paths),
  );
  const work = rowToWork(detail.row, detail.rawVariants, liveProbes, root);
  catalog.syncTotalDurationSec(detail.row, work.totalDurationSec);
  return work;
}

export async function getWorkWithLiveProbe(
  db: Db,
  query: WorkQueryRepository,
  catalog: CatalogWorkRepository,
  id: string,
  root: string,
): Promise<Work | null> {
  const detail = query.fetchWorkDetail(id);
  if (!detail) return null;
  return resolveWorkWithLiveProbe(db, query, catalog, detail, root);
}
