import { existsSync } from "node:fs";
import { prepareSingleMeta } from "./scanRegister.ts";
import type { PreparedMeta } from "./scanTypes.ts";
import { join } from "node:path";
import type {
  Condition,
  DataIntegrityWarning,
  IdentityConflictReassignBody,
  IdentityConflict,
  NormalizedTag,
  PlayHistory,
  ResumeBody,
  Work,
  WorkBookmarkPatch,
  WorkBookmarkResult,
  WorkBulkChangeResult,
  WorkBulkTagResult,
  WorkBulkUnregisterResult,
  WorkCreateBody,
  WorkCreateResponse,
  WorkEditSnapshot,
  WorkExpansion,
  WorkExpansionRequest,
  WorkRegisterPreview,
  WorkSourceMutationResult,
  WorkSourcePatch,
  WorkspacePath,
  UnregisterMissingWorksResult,
} from "@mimimilli/shared";
import type {
  ConditionGroupQuery,
  ConditionWorkIdsQuery,
  ConditionWorksQuery,
  EvalContext,
} from "../../adapter/condition.ts";
import { errorMessage, resolveWorkPlacement, tagEquals } from "@mimimilli/shared";
import { type Db } from "./db.ts";
import type { DlsiteCache } from "./dlsiteCache.ts";
import type { DlsiteParser } from "./dlsite.ts";
import { createDlsiteProductResolver, readUsableDlsite } from "./dlsiteProductResolve.ts";
import { MetaMutationReject, encodeMetaRaw, patchMetaFileCas, readMetaSource } from "./meta.ts";
import {
  SOURCE_IDENTITY_MISMATCH_MESSAGE,
  SOURCE_RELOAD_FAILED_MESSAGE,
  SourceChangedError,
  SourceConflictError,
  SourceReloadUnresolvedError,
  UnregisterStagingConflictError,
} from "../../errors.ts";
import { removeIdentityConflictPath } from "../../core/identityConflicts.ts";
import { validateResumeRequest } from "../../core/resumeValidation.ts";
import { expandRequestedWorks } from "../../core/workExpansion.ts";
import { identityConflictMetaPath, identityConflictPathOf, resolveWithin } from "./paths.ts";
import { Scanner } from "./scanner.ts";
import { logDataIntegritySkips, toDataIntegrityWarning } from "./dataIntegrity.ts";
import { formatError, getCategoryLogger } from "../../lib/logger.ts";
import { createEventLoopYielder } from "../../lib/eventLoopYield.ts";
import type { CatalogWorkRepository } from "./catalogWorkRepository.ts";
import type { UserWorkStateRepository } from "./userWorkStateRepository.ts";
import type { WorkQueryRepository } from "./workQueryRepository.ts";
import { getWorkFromCatalog, getWorkWithLiveProbe } from "./workRefresh.ts";
import { naturalCompare } from "./naturalCompare.ts";
import { isPerFileFsError } from "../../lib/fsError.ts";
import {
  isWorkSourceError,
  mapMetaReadError,
  mutateVerifiedMetaSource,
  mutationResultFromOutcome,
  projectVerifiedSource,
  readVerifiedEditSource,
  toEditSnapshot,
  type VerifiedMetaSource,
} from "./workEditSource.ts";
import { registrationTargetOfPath } from "./registrationTarget.ts";
import { buildWorkRegisterPreview, createWorkFromPath, unregisterWork } from "./workRegister.ts";
import { lookupKeys, matchUnder } from "../../core/libraryLookup.ts";
import { chunk } from "./workQuerySql.ts";

const scanLogger = getCategoryLogger("scan");

/** 一括投影の1回あたりの作品数。1回の公開トランザクションと保持するメタの量を抑える */
const BULK_PROJECTION_CHUNK_SIZE = 500;

export function createWorkMethods(deps: {
  db: Db;
  query: WorkQueryRepository;
  catalog: CatalogWorkRepository;
  user: UserWorkStateRepository;
  scanner: Scanner;
  requireRoot: () => string;
  dlsiteCache: DlsiteCache;
  parser: DlsiteParser;
}) {
  const { db, query, catalog, user, scanner, requireRoot, dlsiteCache } = deps;
  const resolveDlsiteProduct = createDlsiteProductResolver(dlsiteCache, deps.parser);
  const readUsableInfo = (productCode: string) =>
    readUsableDlsite(resolveDlsiteProduct, productCode)?.info ?? null;

  function recordIdentityConflict(workId: string, ownerMetaPath: string, conflictMetaPath: string) {
    const root = requireRoot();
    const ownerPath = identityConflictPathOf(root, ownerMetaPath);
    const conflictPath = identityConflictPathOf(root, conflictMetaPath);
    const diagnostics = catalog.listIdentityConflicts();
    const existing = diagnostics.find(
      (diagnostic): diagnostic is Extract<IdentityConflict, { kind: "identity_conflict" }> =>
        diagnostic.kind === "identity_conflict" && diagnostic.workId === workId,
    );
    if (existing) {
      existing.paths = [...new Set([...existing.paths, ownerPath, conflictPath])].sort(
        naturalCompare,
      );
    } else {
      diagnostics.push({
        kind: "identity_conflict",
        workId,
        paths: [ownerPath, conflictPath].sort(naturalCompare),
      });
    }
    catalog.replaceIdentityConflicts(diagnostics);
  }

  /** 旧IDを宣言している、再採番した以外のメタファイル（読めるもののうち先頭）。無ければ null */
  function findRemainingDeclarer(
    root: string,
    workId: string,
    conflictPaths: readonly string[],
    reassignedPath: string,
  ): PreparedMeta | null {
    for (const path of conflictPaths) {
      if (path === reassignedPath) continue;
      const target = resolveWithin(root, join(root, path));
      if (!target) continue;
      const metaPath = identityConflictMetaPath(target);
      try {
        const declared = readMetaSource(metaPath);
        if (declared.meta.id === workId) return prepareSingleMeta(metaPath, declared);
      } catch {
        continue;
      }
    }
    return null;
  }

  function metaPathForTarget(target: string): string | null {
    const metaPath = registrationTargetOfPath(target)?.placement.metaPath;
    return metaPath && existsSync(metaPath) ? metaPath : null;
  }

  async function persistSourceMutation(
    verified: ReturnType<typeof mutateVerifiedMetaSource>,
  ): Promise<WorkSourceMutationResult | null> {
    if (!verified) return null;
    return projectVerifiedSource(scanner, verified, requireRoot());
  }

  /** 単体・一括のタグ操作の共通処理。値が変わったときだけ正本を書き、changed で知らせる。作品が無ければ verified は null */
  function writeWorkTag(
    id: string,
    tag: NormalizedTag,
    mode: "add" | "remove",
  ): { verified: VerifiedMetaSource | null; changed: boolean } {
    let changed = false;
    const verified = mutateVerifiedMetaSource(catalog, id, (source) => {
      const has = source.meta.tags.some((existing) => tagEquals(existing, tag));
      if (has === (mode === "add")) return source.bytes;
      changed = true;
      const raw = JSON.parse(source.bytes.toString("utf-8")) as Record<string, unknown>;
      raw.tags =
        mode === "add"
          ? [...source.meta.tags, tag]
          : source.meta.tags.filter((existing) => !tagEquals(existing, tag));
      return encodeMetaRaw(raw);
    });
    return { verified, changed };
  }

  async function changeWorkTag(
    id: string,
    tag: NormalizedTag,
    mode: "add" | "remove",
  ): Promise<WorkSourceMutationResult | null> {
    const { verified } = writeWorkTag(id, tag, mode);
    return verified ? projectVerifiedSource(scanner, verified, requireRoot()) : null;
  }

  /**
   * 作品ごとに source を読んでその revision で書き、投影はまとめて行う。
   * その作品だけの失敗（作品が無い・source の読み込み失敗や競合）は failedIds に入れて残りを続け、それ以外の例外は投げる
   */
  async function bulkChangeWorkTag(
    ids: readonly string[],
    tag: NormalizedTag,
    mode: "add" | "remove",
  ): Promise<WorkBulkTagResult> {
    const changedIds: string[] = [];
    const failedIds: string[] = [];
    const pendingIds: string[] = [];
    const written: VerifiedMetaSource[] = [];
    const yieldToEventLoop = createEventLoopYielder();
    const flushWritten = async (): Promise<void> => {
      pendingIds.push(...(await projectWritten(written.splice(0))));
    };
    try {
      for (const id of ids) {
        await yieldToEventLoop();
        try {
          const { verified, changed } = writeWorkTag(id, tag, mode);
          if (!verified) failedIds.push(id);
          else if (changed) {
            changedIds.push(id);
            written.push(verified);
          }
        } catch (error) {
          if (!isWorkSourceError(error) && !isPerFileFsError(error)) throw error;
          scanLogger.warn("タグの一括操作で作品を処理できませんでした", {
            workId: id,
            error: errorMessage(error),
          });
          failedIds.push(id);
        }
        if (written.length >= BULK_PROJECTION_CHUNK_SIZE) await flushWritten();
      }
    } finally {
      // 全体の失敗で止まるときも、書けた source は一覧へ反映してから例外を返す
      await flushWritten();
    }
    return { changedIds, failedIds, pendingIds };
  }

  /** 一覧へ反映できなかった（published にならなかった）作品のIDを返す */
  async function projectWritten(written: readonly VerifiedMetaSource[]): Promise<string[]> {
    const pendingIds: string[] = [];
    for (const part of chunk([...written], BULK_PROJECTION_CHUNK_SIZE)) {
      const outcomes = await scanner.projectPreparedBatch(
        part.map((verified) => prepareSingleMeta(verified.metaPath, verified.source)),
        [],
        { reuseProbeCache: true },
      );
      outcomes.forEach((outcome, index) => {
        if (outcome.status === "published") return;
        const workId = part[index]!.source.meta.id;
        pendingIds.push(workId);
        scanLogger.warn("タグの一括操作の一覧への反映が保留になりました", {
          workId,
          reason: outcome.reason,
        });
      });
    }
    return pendingIds;
  }

  /** onlyMissing: 解除の直前に今も missing の作品だけを対象にし、戻った作品は結果に含めず飛ばす */
  async function unregisterEach(
    ids: readonly string[],
    options: { onlyMissing?: boolean } = {},
  ): Promise<WorkBulkUnregisterResult> {
    const root = requireRoot();
    const deletedIds: string[] = [];
    const failedIds: string[] = [];
    const yieldToEventLoop = createEventLoopYielder();
    for (const id of ids) {
      await yieldToEventLoop();
      if (options.onlyMissing && query.getWorkStatuses([id]).get(id) !== "missing") continue;
      try {
        if (unregisterWork(catalog, user, root, id)) deletedIds.push(id);
        else failedIds.push(id);
      } catch (error) {
        if (!(error instanceof UnregisterStagingConflictError)) throw error;
        scanLogger.warn("登録解除できませんでした", {
          workId: id,
          ...formatError(error),
          ...error.logContext(),
        });
        failedIds.push(id);
      }
    }
    return { deletedIds, failedIds };
  }

  return {
    async queryWorks(conditionQuery: ConditionWorksQuery, ctx: EvalContext) {
      return query.queryWorksByCondition(conditionQuery, requireRoot(), ctx);
    },

    async groupWorks(groupQuery: ConditionGroupQuery, ctx: EvalContext) {
      return query.groupWorksByCondition(groupQuery, ctx);
    },

    async groupPathCounts(groupQuery: ConditionGroupQuery, ctx: EvalContext) {
      return query.groupPathCountsByCondition(groupQuery, ctx);
    },

    async lookupLibrary(q: string) {
      const keys = lookupKeys(q);
      return {
        under: matchUnder(keys, user.listTagPrefixes(), query.hasTagUnder(keys.key), () =>
          query.pathCountsOfAllWorks(),
        ),
        ...query.lookupTagsAndWorks(keys),
      };
    },

    async countByConditions(conditions: Condition[], ctx: EvalContext) {
      return query.countByConditions(conditions, ctx);
    },

    async getWork(id: string): Promise<Work | null> {
      return getWorkFromCatalog(query, id, requireRoot());
    },

    async expandWorks(requests: WorkExpansionRequest["works"]): Promise<WorkExpansion[]> {
      const root = requireRoot();
      return expandRequestedWorks(requests, (workId) => getWorkFromCatalog(query, workId, root));
    },

    async prepareWorkPlayback(id: string): Promise<Work | null> {
      return getWorkWithLiveProbe(db, query, catalog, id, requireRoot());
    },

    async getWorkEditSnapshot(id: string): Promise<WorkEditSnapshot | null> {
      const verified = readVerifiedEditSource(catalog, id);
      if (!verified) return null;
      return toEditSnapshot(verified.source, verified.physicalPath, requireRoot());
    },

    async getWorkRegisterPreview(path: WorkspacePath): Promise<WorkRegisterPreview | null> {
      const root = requireRoot();
      const target = resolveWithin(root, join(root, path));
      if (!target) return null;
      try {
        const registrationTarget = registrationTargetOfPath(target);
        return registrationTarget
          ? buildWorkRegisterPreview(query, registrationTarget, root)
          : null;
      } catch {
        return null;
      }
    },

    async createWork(body: WorkCreateBody): Promise<WorkCreateResponse | null> {
      const root = requireRoot();
      return await createWorkFromPath({ db, query, catalog, user }, scanner, root, body, {
        dlsiteCache,
        readUsableInfo,
      });
    },

    async reassignIdentityConflict(
      body: IdentityConflictReassignBody,
    ): Promise<WorkSourceMutationResult | null> {
      const diagnostic = catalog
        .listIdentityConflicts()
        .find((candidate) => candidate.paths.includes(body.path));
      if (!diagnostic) return null;

      const root = requireRoot();
      const target = resolveWithin(root, join(root, body.path));
      if (!target) return null;
      const metaPath = identityConflictMetaPath(target);
      let source;
      try {
        source = readMetaSource(metaPath);
      } catch (error) {
        mapMetaReadError(error);
      }
      if (source.meta.id !== diagnostic.workId) return null;

      const reassignsOwnerRow =
        query.getScanWorkStates([diagnostic.workId]).get(diagnostic.workId)?.metaPath === metaPath;
      const updated = patchMetaFileCas(metaPath, source.sourceRevision, {
        id: crypto.randomUUID(),
      });
      const physicalPath = resolveWorkPlacement(metaPath, updated.meta).physicalPath;
      // 旧IDの行は、旧IDを宣言している残りのメタファイルへ移す。無ければ次のスキャンと同じく missing にする
      const rebound = reassignsOwnerRow
        ? findRemainingDeclarer(root, diagnostic.workId, diagnostic.paths, body.path)
        : null;
      const [outcome, ...others] = await scanner.projectPreparedBatch(
        [prepareSingleMeta(metaPath, updated), ...(rebound ? [rebound] : [])],
        reassignsOwnerRow && !rebound ? [diagnostic.workId] : [],
      );
      for (const each of [outcome!, ...others]) {
        if (each.status === "unpublished" && each.reason === "source_changed") {
          throw new SourceChangedError();
        }
        if (each.status !== "published")
          throw new SourceConflictError(SOURCE_RELOAD_FAILED_MESSAGE);
      }
      catalog.replaceIdentityConflicts(
        removeIdentityConflictPath(catalog.listIdentityConflicts(), diagnostic.workId, body.path),
      );
      return mutationResultFromOutcome(toEditSnapshot(updated, physicalPath, root), outcome!);
    },

    async projectWorkSource(path: WorkspacePath): Promise<WorkSourceMutationResult | null> {
      const root = requireRoot();
      const target = resolveWithin(root, join(root, path));
      if (!target) return null;
      const metaPath = metaPathForTarget(target);
      if (!metaPath) return null;
      let source;
      try {
        source = readMetaSource(metaPath);
      } catch (error) {
        mapMetaReadError(error);
      }
      const physicalPath = resolveWorkPlacement(metaPath, source.meta).physicalPath;
      const existing = query.getScanWorkStates([source.meta.id]).get(source.meta.id);
      if (existing && existing.metaPath !== metaPath && existing.status !== "missing") {
        recordIdentityConflict(source.meta.id, existing.metaPath, metaPath);
        return {
          snapshot: toEditSnapshot(source, physicalPath, root),
          projection: { status: "pending", reason: "identity_conflict" },
        };
      }
      try {
        const outcome = await scanner.projectPrepared(prepareSingleMeta(metaPath, source));
        return mutationResultFromOutcome(toEditSnapshot(source, physicalPath, root), outcome);
      } catch (error) {
        scanLogger.error("作品の一覧反映に失敗しました", {
          workId: source.meta.id,
          error: errorMessage(error),
        });
        return {
          snapshot: toEditSnapshot(source, physicalPath, root),
          projection: { status: "pending", reason: "error" },
        };
      }
    },

    async reloadWork(id: string): Promise<boolean> {
      const location = catalog.getWorkSourceLocation(id);
      if (!location) return false;
      let source;
      try {
        source = readMetaSource(location.metaPath);
      } catch (error) {
        mapMetaReadError(error);
      }
      if (source.meta.id !== id) throw new SourceConflictError(SOURCE_IDENTITY_MISMATCH_MESSAGE);
      const outcome = await scanner.projectPrepared(prepareSingleMeta(location.metaPath, source));
      if (outcome.status === "unpublished" && outcome.reason === "source_changed") {
        throw new SourceChangedError();
      }
      if (outcome.status !== "published") {
        throw new SourceConflictError(SOURCE_RELOAD_FAILED_MESSAGE);
      }
      if (query.listDataIntegritySkips([id]).length > 0) {
        throw new SourceReloadUnresolvedError();
      }
      return true;
    },

    async deleteWork(id: string): Promise<boolean> {
      return unregisterWork(catalog, user, requireRoot(), id);
    },

    async getWorkStatuses(ids: readonly string[]): Promise<Map<string, Work["status"]>> {
      return query.getWorkStatuses(ids);
    },

    async countMissingWorks(): Promise<number> {
      return query.countWorksByStatus("missing");
    },

    async unregisterMissingWorks(): Promise<UnregisterMissingWorksResult> {
      const { deletedIds, failedIds } = await unregisterEach(query.listWorkIdsByStatus("missing"), {
        onlyMissing: true,
      });
      return { deletedCount: deletedIds.length, failedCount: failedIds.length };
    },

    async patchWorkSource(
      id: string,
      patch: WorkSourcePatch,
    ): Promise<WorkSourceMutationResult | null> {
      return persistSourceMutation(
        mutateVerifiedMetaSource(catalog, id, (source) => {
          if (source.sourceRevision !== patch.sourceRevision) {
            return new MetaMutationReject(new SourceChangedError());
          }
          const raw = JSON.parse(source.bytes.toString("utf-8")) as Record<string, unknown>;
          if (patch.title !== undefined) raw.title = patch.title;
          if (patch.tags !== undefined) raw.tags = patch.tags;
          if (patch.urls !== undefined) raw.urls = patch.urls;
          return encodeMetaRaw(raw);
        }),
      );
    },

    async patchWorkBookmark(
      id: string,
      patch: WorkBookmarkPatch,
    ): Promise<WorkBookmarkResult | null> {
      if (!catalog.workExists(id)) return null;
      user.patchBookmarked(id, patch.bookmarked);
      return { bookmarked: patch.bookmarked };
    },

    async addWorkTag(id: string, tag: NormalizedTag): Promise<WorkSourceMutationResult | null> {
      return changeWorkTag(id, tag, "add");
    },

    async removeWorkTag(id: string, tag: NormalizedTag): Promise<WorkSourceMutationResult | null> {
      return changeWorkTag(id, tag, "remove");
    },

    async bulkAddWorkTag(ids: readonly string[], tag: NormalizedTag): Promise<WorkBulkTagResult> {
      return bulkChangeWorkTag(ids, tag, "add");
    },

    async bulkRemoveWorkTag(
      ids: readonly string[],
      tag: NormalizedTag,
    ): Promise<WorkBulkTagResult> {
      return bulkChangeWorkTag(ids, tag, "remove");
    },

    async bulkPatchBookmark(
      ids: readonly string[],
      bookmarked: boolean,
    ): Promise<WorkBulkChangeResult> {
      const existing = catalog.existingWorkIds(ids);
      return {
        changedIds: user.setBookmarkedBulk(
          ids.filter((id) => existing.has(id)),
          bookmarked,
        ),
        failedIds: ids.filter((id) => !existing.has(id)),
      };
    },

    async bulkUnregisterWorks(ids: readonly string[]): Promise<WorkBulkUnregisterResult> {
      return unregisterEach(ids);
    },

    async countWorkTags(ids: readonly string[]): Promise<Record<string, number>> {
      return query.countTagsOfWorks([...ids]);
    },

    async listWorkIds(idsQuery: ConditionWorkIdsQuery, ctx: EvalContext) {
      return query.queryWorkIdsByCondition(idsQuery, requireRoot(), ctx);
    },

    async saveResume(id: string, body: ResumeBody): Promise<boolean> {
      if (!catalog.workExists(id)) return false;
      const track = catalog.resolveResumeTrackDuration(id, body.variantId, body.trackId);
      validateResumeRequest(track, body.offsetSec);
      return user.saveResume(id, body);
    },

    async touchLastPlayed(id: string): Promise<string | null> {
      if (!catalog.workExists(id)) return null;
      return user.touchLastPlayed(id);
    },

    async recordCompletion(id: string): Promise<string | null> {
      if (!catalog.workExists(id)) return null;
      return user.recordCompletion(id);
    },

    async clearPlayHistory(id: string): Promise<PlayHistory | null> {
      if (!catalog.workExists(id)) return null;
      const resume = getWorkFromCatalog(query, id, requireRoot())?.resume ?? null;
      const cleared = user.clearPlayHistory(id);
      return cleared ? { resume, ...cleared } : null;
    },

    async restorePlayHistory(id: string, history: PlayHistory): Promise<boolean> {
      if (!catalog.workExists(id)) return false;
      if (history.resume) {
        const track = catalog.resolveResumeTrackDuration(
          id,
          history.resume.variantId,
          history.resume.trackId,
        );
        validateResumeRequest(track, history.resume.offsetSec);
      }
      return user.restorePlayHistory(id, history);
    },

    async listTags(): Promise<string[]> {
      return query.listAllTagNames();
    },

    async exportLibrary(): Promise<{ data: string; dataIntegrityWarning?: DataIntegrityWarning }> {
      const { summaries, skipped } = query.listSummaries();
      logDataIntegritySkips(scanLogger, "export", skipped);
      const dataIntegrityWarning = toDataIntegrityWarning(skipped);
      const payload: {
        version: number;
        works: typeof summaries;
        dataIntegritySkips?: typeof skipped;
      } = { version: 1, works: summaries };
      if (skipped.length > 0) {
        payload.dataIntegritySkips = skipped.map((skip) => ({
          workId: skip.workId,
          reason: skip.reason,
        }));
      }
      return {
        data: JSON.stringify(payload, null, 2),
        dataIntegrityWarning,
      };
    },
  };
}
