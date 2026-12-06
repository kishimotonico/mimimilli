import { thumbnailCacheNames } from "./thumbnailCache.ts";
import type { SummaryLoadSkip } from "./workRowMapping.ts";

export type CoverSnapshotGapReason = "work-load-failed" | "cover-unmeasured";

export interface CoverSnapshotGap {
  workId: string;
  reason: CoverSnapshotGapReason;
}

export interface CoverSnapshot {
  workCount: number;
  validNames: Set<string>;
  gaps: CoverSnapshotGap[];
}

/** サムネイルキャッシュGCの判断材料。作品ごとのカバー列と、読めずに外れた作品 */
export interface CoverSnapshotInput {
  works: ReadonlyArray<{
    id: string;
    coverImage: string | null;
    coverWidth: number | null;
    coverHeight: number | null;
    sourceSize: number | null;
    sourceMtimeMs: number | null;
  }>;
  skipped: readonly SummaryLoadSkip[];
}

export function isCoverSnapshotComplete(snapshot: CoverSnapshot): boolean {
  return snapshot.workCount > 0 && snapshot.gaps.length === 0;
}

export function countCoverSnapshotGapsByReason(
  gaps: CoverSnapshotGap[],
): Partial<Record<CoverSnapshotGapReason, number>> {
  const counts: Partial<Record<CoverSnapshotGapReason, number>> = {};
  for (const gap of gaps) {
    counts[gap.reason] = (counts[gap.reason] ?? 0) + 1;
  }
  return counts;
}

export function buildCoverSnapshot(
  input: CoverSnapshotInput,
  options?: { throwIfCancelled?: () => void },
): CoverSnapshot {
  const checkpoint = options?.throwIfCancelled ?? (() => {});
  const gaps: CoverSnapshotGap[] = input.skipped.map((skip) => ({
    workId: skip.workId,
    reason: "work-load-failed",
  }));
  const validNames = new Set<string>();

  checkpoint();
  for (const work of input.works) {
    if (work.coverImage === null) continue;
    if (work.sourceSize === null || work.sourceMtimeMs === null) {
      gaps.push({ workId: work.id, reason: "cover-unmeasured" });
      continue;
    }
    for (const name of thumbnailCacheNames(work.id, {
      size: work.sourceSize,
      mtimeMs: work.sourceMtimeMs,
    })) {
      validNames.add(name);
    }
  }

  return { workCount: input.works.length, validNames, gaps };
}
