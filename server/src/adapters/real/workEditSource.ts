import {
  errorMessage,
  relativeWithinRoot,
  resolveWorkPlacement,
  type WorkEditSnapshot,
  type WorkSourceMutationResult,
} from "@mimimilli/shared";
import { prepareSingleMeta } from "./scanRegister.ts";
import {
  SOURCE_FILE_BROKEN_MESSAGE,
  SOURCE_FILE_MISSING_MESSAGE,
  SOURCE_FORMAT_UNSUPPORTED_MESSAGE,
  SOURCE_IDENTITY_MISMATCH_MESSAGE,
  SOURCE_LOCATION_MISMATCH_MESSAGE,
  SourceChangedError,
  SourceConflictError,
  SourceParseError,
  SourceReloadUnresolvedError,
} from "../../errors.ts";
import { getCategoryLogger } from "../../lib/logger.ts";
import type { CatalogWorkRepository } from "./catalogWorkRepository.ts";
import {
  MetaMutationReject,
  MetaParseError,
  encodeMetaRaw,
  mutateMetaSource,
  readMetaSource,
  type MetaSource,
} from "./meta.ts";
import type { Scanner } from "./scanner.ts";
import type { ProjectOutcome } from "./scanTypes.ts";

export type WorkSourceLocation = {
  metaPath: string;
  physicalPath: string;
};

export type VerifiedMetaSource = {
  source: MetaSource;
  metaPath: string;
  physicalPath: string;
};

/** その作品の source だけの失敗（読み込み不能・競合・変更の衝突）。全体に効く例外は含まない */
export function isWorkSourceError(error: unknown): boolean {
  return (
    error instanceof SourceChangedError ||
    error instanceof SourceConflictError ||
    error instanceof SourceParseError ||
    error instanceof SourceReloadUnresolvedError
  );
}

const PER_FILE_FS_ERROR_CODES = new Set([
  "EACCES",
  "EPERM",
  "ENOENT",
  "EISDIR",
  "ENOTDIR",
  "EBUSY",
]);

/** そのファイルだけの入出力の失敗。ディスクがいっぱい（ENOSPC）など全体に効くものは含まない */
export function isPerFileFsError(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException | null)?.code;
  return typeof code === "string" && PER_FILE_FS_ERROR_CODES.has(code);
}

export function mapMetaReadError(error: unknown): never {
  if ((error as NodeJS.ErrnoException).code === "ENOENT") {
    throw new SourceConflictError(SOURCE_FILE_MISSING_MESSAGE);
  }
  if (error instanceof MetaParseError) {
    if (error.kind === "formatVersion") {
      throw new SourceParseError(SOURCE_FORMAT_UNSUPPORTED_MESSAGE);
    }
    throw new SourceParseError(SOURCE_FILE_BROKEN_MESSAGE);
  }
  throw error;
}

export function assertSourceMatchesCatalog(
  source: MetaSource,
  workId: string,
  location: WorkSourceLocation,
): void {
  if (source.meta.id !== workId) {
    throw new SourceConflictError(SOURCE_IDENTITY_MISMATCH_MESSAGE);
  }
  if (resolveWorkPlacement(location.metaPath, source.meta).physicalPath !== location.physicalPath) {
    throw new SourceConflictError(SOURCE_LOCATION_MISMATCH_MESSAGE);
  }
}

export function toEditSnapshot(
  source: MetaSource,
  physicalPath: string,
  root: string,
): WorkEditSnapshot {
  return {
    sourceRevision: source.sourceRevision,
    id: source.meta.id,
    physicalPath,
    relativePath: relativeWithinRoot(physicalPath, root),
    title: source.meta.title,
    tags: source.meta.tags,
    urls: source.meta.urls,
    coverImage: source.meta.coverImage ?? null,
    dlsite: source.meta.dlsite,
  };
}

export function readVerifiedEditSource(
  catalog: CatalogWorkRepository,
  workId: string,
): VerifiedMetaSource | null {
  const location = catalog.getWorkSourceLocation(workId);
  if (!location) return null;
  let source: MetaSource;
  try {
    source = readMetaSource(location.metaPath);
  } catch (error) {
    mapMetaReadError(error);
  }
  assertSourceMatchesCatalog(source, workId, location);
  return { source, ...location };
}

export function mutateVerifiedMetaSource(
  catalog: CatalogWorkRepository,
  workId: string,
  mutate: (source: MetaSource) => Uint8Array | MetaMutationReject,
): VerifiedMetaSource | null {
  const location = catalog.getWorkSourceLocation(workId);
  if (!location) return null;
  let source: MetaSource;
  try {
    source = mutateMetaSource(location.metaPath, (locked) => {
      try {
        assertSourceMatchesCatalog(locked, workId, location);
      } catch (error) {
        return new MetaMutationReject(error instanceof Error ? error : new Error(String(error)));
      }
      return mutate(locked);
    });
  } catch (error) {
    mapMetaReadError(error);
  }
  return { source, ...location };
}

export function mutationResultFromOutcome(
  snapshot: WorkEditSnapshot,
  outcome: ProjectOutcome,
): WorkSourceMutationResult {
  if (outcome.status === "published") {
    return { snapshot, projection: { status: "published" } };
  }
  return {
    snapshot,
    projection: {
      status: "pending",
      reason: outcome.reason === "error" ? "error" : "source_changed",
    },
  };
}

const scanLogger = getCategoryLogger("scan");

export async function projectVerifiedSource(
  scanner: Scanner,
  verified: VerifiedMetaSource,
  root: string,
): Promise<WorkSourceMutationResult> {
  const snapshot = toEditSnapshot(verified.source, verified.physicalPath, root);
  try {
    const outcome = await scanner.projectPrepared(
      prepareSingleMeta(verified.metaPath, verified.source),
      { reuseProbeCache: true },
    );
    return mutationResultFromOutcome(snapshot, outcome);
  } catch (error) {
    scanLogger.error("作品の一覧反映に失敗しました", {
      workId: snapshot.id,
      error: errorMessage(error),
    });
    return { snapshot, projection: { status: "pending", reason: "error" } };
  }
}

export { encodeMetaRaw, MetaMutationReject };
