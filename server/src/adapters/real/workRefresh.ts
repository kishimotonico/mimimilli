import type { Work, WorkExpansion, WorkExpansionRequest } from "@mimimilli/shared";
import { expandRequestedWorks } from "../../core/workExpansion.ts";
import { getCategoryLogger } from "../../lib/logger.ts";
import type { CatalogWorkRepository } from "./catalogWorkRepository.ts";
import { logDataIntegritySkips } from "./dataIntegrity.ts";
import type { WorkQueryRepository } from "./workQueryRepository.ts";
import { cachedFileProbeMap, liveFileProbeMap } from "./workProbe.ts";
import { PersistentDataError, rowToWork, type SummaryLoadSkip } from "./workRowMapping.ts";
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

/** キューへ入れる作品を catalog から展開する。保存値が読めない作品は登録なしとして返し、要求全体は落とさない */
export function expandWorksFromCatalog(
  query: WorkQueryRepository,
  requests: WorkExpansionRequest["works"],
  root: string,
): WorkExpansion[] {
  const skipped: SummaryLoadSkip[] = [];
  const expansions = expandRequestedWorks(requests, (workId) => {
    try {
      return getWorkFromCatalog(query, workId, root);
    } catch (error) {
      if (!(error instanceof PersistentDataError)) throw error;
      skipped.push({ workId, reason: error.message });
      return null;
    }
  });
  logDataIntegritySkips(expansionLogger, "expansion", skipped);
  return expansions;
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
