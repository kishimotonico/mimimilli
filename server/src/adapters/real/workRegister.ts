// ファイルモードからの手動作品登録。メタファイル生成のみ行い、物理ファイルは移動しない。
import { existsSync, renameSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import type {
  DlsiteWorkInfo,
  MetaFile,
  WorkCreateBody,
  WorkRegisterPreview,
  WorkCreateResponse,
  WorkSourceMutationResult,
} from "@mimimilli/shared";
import { formatError, getCategoryLogger } from "../../lib/logger.ts";
import { isPerFileFsError } from "../../lib/fsError.ts";
import { isDlsiteUrl, planDlsiteRegistration } from "@mimimilli/shared";
import { inspectMetaFile } from "./meta.ts";
import { metaStagingPath } from "./metaStaging.ts";
import { identityConflictPathOf, resolveWithin, toPortableRelativePath } from "./paths.ts";
import { UnregisterStagingConflictError, WorkRegisterError } from "../../errors.ts";
import { assertRegistrationAllowed } from "../../core/workRegistrationGuard.ts";
import { fileRegisterNaming, folderRegisterNaming } from "../../core/workRegisterPreview.ts";
import { removeIdentityConflictPath } from "../../core/identityConflicts.ts";
import { isPathWithin } from "../../lib/path.ts";
import type { Db } from "./db.ts";
import type { CatalogWorkRepository } from "./catalogWorkRepository.ts";
import type { UserWorkStateRepository } from "./userWorkStateRepository.ts";
import type { WorkQueryRepository } from "./workQueryRepository.ts";
import type { Scanner } from "./scanner.ts";
import type { DlsiteCache } from "./dlsiteCache.ts";
import { saveWithDlsiteCover } from "./dlsiteCoverStaging.ts";
import type { ProjectOutcome, RestoreMetaPatch } from "./scanTypes.ts";
import {
  assertNoIdentityConflict,
  inspectOrphanMeta,
  registrationConflictCheck,
  registrationTargetOfPath,
  targetName,
  type RegistrationTarget,
} from "./registrationTarget.ts";
import { mutationResultFromOutcome, toEditSnapshot } from "./workEditSource.ts";

function mutationResultFromProjectOutcome(
  outcome: ProjectOutcome,
  physicalPath: string,
  root: string,
): WorkSourceMutationResult {
  return mutationResultFromOutcome(
    toEditSnapshot(
      {
        bytes: outcome.snapshot.bytes,
        meta: outcome.snapshot.meta,
        sourceRevision: outcome.snapshot.sourceRevision,
      },
      physicalPath,
      root,
    ),
    outcome,
  );
}

const workRegisterLogger = getCategoryLogger("scan");

const STAGING_STATE_CONFLICT_MESSAGE = "メタファイルの退避状態が矛盾しているため登録解除できません";
const STAGING_FAILED_MESSAGE = "メタファイルを退避できないため登録解除できません";
const RESTORE_FAILED_MESSAGE = "退避したメタファイルを復元できないため登録解除できません";

/** そのファイルだけの失敗は固定文言の登録解除の失敗にし、ディスク全体に効く失敗などはそのまま投げる */
function throwStagingError(error: unknown, message: string, detail: string): never {
  if (!isPerFileFsError(error)) throw error;
  throw new UnregisterStagingConflictError(message, detail, { cause: error });
}

interface MetaDeletionPlan {
  canonicalPath: string;
  stagedPath: string;
}

function metaFileIdMatches(metaPath: string, workId: string): boolean {
  try {
    return inspectMetaFile(metaPath).declaredId === workId;
  } catch {
    return false;
  }
}

function findStagedMetaPlan(workId: string, canonicalPath: string): MetaDeletionPlan | null {
  const stagedPath = metaStagingPath(canonicalPath);
  if (existsSync(stagedPath) && metaFileIdMatches(stagedPath, workId)) {
    return { canonicalPath, stagedPath };
  }
  return null;
}

/** 登録解除時に退避・削除するメタファイルパスを解決する。 */
function resolveMetaDeletionPlan(workId: string, metaPath: string): MetaDeletionPlan | null {
  const staged = findStagedMetaPlan(workId, metaPath);
  if (staged) return staged;
  if (existsSync(metaPath)) {
    return { canonicalPath: metaPath, stagedPath: metaStagingPath(metaPath) };
  }
  return null;
}

function stageMetaForDeletion(plan: MetaDeletionPlan): void {
  if (existsSync(plan.stagedPath)) {
    if (existsSync(plan.canonicalPath)) {
      throw new UnregisterStagingConflictError(
        STAGING_STATE_CONFLICT_MESSAGE,
        `正本と退避が同時に存在します (${plan.canonicalPath})`,
      );
    }
    return;
  }
  if (!existsSync(plan.canonicalPath)) return;
  try {
    renameSync(plan.canonicalPath, plan.stagedPath);
  } catch (error) {
    throwStagingError(
      error,
      STAGING_FAILED_MESSAGE,
      `メタを退避できません: ${plan.canonicalPath} → ${plan.stagedPath}`,
    );
  }
}

function restoreStagedMeta(plan: MetaDeletionPlan): void {
  if (!existsSync(plan.stagedPath)) return;
  if (existsSync(plan.canonicalPath)) {
    throw new UnregisterStagingConflictError(
      RESTORE_FAILED_MESSAGE,
      `正本パスが既に存在します (${plan.canonicalPath})`,
    );
  }
  try {
    renameSync(plan.stagedPath, plan.canonicalPath);
  } catch (error) {
    throwStagingError(
      error,
      RESTORE_FAILED_MESSAGE,
      `退避したメタを復元できません: ${plan.stagedPath} → ${plan.canonicalPath}`,
    );
  }
}

/** 登録解除が確定した後の退避メタの削除。失敗しても作品は消えているので復元せず、残骸は次のスキャンが回収する */
function deleteStagedMeta(plan: MetaDeletionPlan, workId: string): void {
  if (!existsSync(plan.stagedPath)) return;
  try {
    unlinkSync(plan.stagedPath);
  } catch (error) {
    workRegisterLogger.warn(
      "登録解除後の退避メタを削除できませんでした。次のスキャンで回収します",
      {
        workId,
        stagedPath: plan.stagedPath,
        ...formatError(error),
      },
    );
  }
}

/** 登録解除の失敗後の復元。復元できなくても元の失敗を隠さないよう、ログに残して握りつぶす */
function restoreStagedMetaAfterFailure(
  plan: MetaDeletionPlan,
  workId: string,
  failure: unknown,
): void {
  try {
    restoreStagedMeta(plan);
  } catch (restoreError) {
    workRegisterLogger.error("登録解除の失敗後に退避したメタを復元できませんでした", {
      workId,
      restoreError: formatError(restoreError),
      cause: formatError(failure),
    });
  }
}

export function unregisterWork(
  catalog: CatalogWorkRepository,
  user: UserWorkStateRepository,
  root: string,
  workId: string,
): boolean {
  const target = catalog.getWorkDeleteTarget(workId);
  if (!target) return false;

  const metaPlan = resolveMetaDeletionPlan(workId, target.metaPath);
  if (metaPlan) stageMetaForDeletion(metaPlan);

  // 旧rootを指すmissing作品などmetaPathが現在のroot配下にない場合、identity_conflict診断に
  // このpathは載り得ないので算出をスキップする（root外パスの相対化は例外になる）。
  const conflictPath = isPathWithin(root, target.metaPath)
    ? identityConflictPathOf(root, target.metaPath)
    : null;

  let deleted: boolean;
  try {
    deleted = catalog.deleteWorkCatalog(workId);
  } catch (error) {
    if (metaPlan) restoreStagedMetaAfterFailure(metaPlan, workId, error);
    throw error;
  }
  if (!deleted) {
    if (metaPlan) restoreStagedMeta(metaPlan);
    return false;
  }

  try {
    user.deleteWorkUserState(workId);
    if (isPathWithin(root, target.metaPath)) {
      catalog.removeInvalidMetaFile(toPortableRelativePath(root, target.metaPath));
    }
    if (conflictPath !== null) {
      catalog.replaceIdentityConflicts(
        removeIdentityConflictPath(catalog.listIdentityConflicts(), workId, conflictPath),
      );
    }
  } catch (error) {
    if (metaPlan) restoreStagedMetaAfterFailure(metaPlan, workId, error);
    throw error;
  }
  if (metaPlan) deleteStagedMeta(metaPlan, workId);
  return true;
}

export function buildWorkRegisterPreview(
  query: WorkQueryRepository,
  target: RegistrationTarget,
  root: string,
): WorkRegisterPreview {
  const name = targetName(target);
  const naming =
    target.placement.kind === "folder" ? folderRegisterNaming(name) : fileRegisterNaming(name);
  const conflict = registrationConflictCheck(query, target, root);
  const orphan =
    query.getWorkByPhysicalPathSync(target.physicalPath) === null
      ? inspectOrphanMetaForPreview(target)
      : null;

  return {
    suggestedTitle: orphan?.meta?.title ?? naming.suggestedTitle,
    tags: orphan?.meta?.tags ?? [],
    detectedRjCode: naming.detectedRjCode,
    descendantWorkCount: conflict.descendantWorkCount,
    alreadyRegistered: conflict.alreadyRegistered,
    orphanedMeta: orphan !== null,
  };
}

// メタ不正・読み取り失敗は preview では隠蔽せず名前へフォールバックする。POST で invalid_meta を返す。
function inspectOrphanMetaForPreview(target: RegistrationTarget): { meta: MetaFile | null } | null {
  if (!existsSync(target.placement.metaPath)) return null;
  try {
    return inspectOrphanMeta(target);
  } catch {
    return { meta: null };
  }
}

export interface WorkRegisterDlsite {
  dlsiteCache: Pick<DlsiteCache, "getCover">;
  readUsableInfo: (productCode: string) => DlsiteWorkInfo | null;
}

export async function createWorkFromPath(
  repos: {
    db: Db;
    query: WorkQueryRepository;
    catalog: CatalogWorkRepository;
    user: UserWorkStateRepository;
  },
  scanner: Scanner,
  root: string,
  body: WorkCreateBody,
  dlsiteDeps: WorkRegisterDlsite,
): Promise<WorkCreateResponse> {
  const { query } = repos;
  const path = resolveWithin(root, join(root, body.path));
  const target = path ? registrationTargetOfPath(path) : null;
  if (!target) {
    throw new WorkRegisterError(
      "invalid_path",
      "指定されたパスは存在しないか、ルート配下ではありません",
    );
  }
  assertRegistrationAllowed(registrationConflictCheck(query, target, root));

  const rjCode = body.rjCode === "" ? null : body.rjCode;
  const info = rjCode ? dlsiteDeps.readUsableInfo(rjCode) : null;
  const plan = planDlsiteRegistration({
    rjCode,
    info,
    title: body.title,
    tags: body.tags,
    apply: { title: false, tags: false, cover: body.applyCover, url: body.applyUrl },
  });
  const orphan = inspectOrphanMeta(target);
  if (orphan) {
    if (orphan.diagnostic !== null) {
      throw new WorkRegisterError("invalid_meta", "メタファイルが不正なため復元できません");
    }
    const { meta } = orphan;
    assertNoIdentityConflict(query, meta.id, target.physicalPath);

    const metaPatch: RestoreMetaPatch = {};
    if (body.title !== meta.title) metaPatch.title = body.title;
    metaPatch.tags = body.tags;

    const { value: prepared, coverSkipped } = await saveWithDlsiteCover(
      {
        cache: dlsiteDeps.dlsiteCache,
        coverUrl: info ? plan.coverUrl : null,
        previousCoverImage: meta.coverImage,
      },
      target.placement,
      root,
      async (cover) => {
        if (info) {
          if (body.applyUrl) {
            metaPatch.urls = [
              ...meta.urls.filter((entry) => !isDlsiteUrl(entry.url)),
              ...(plan.dlsiteUrl ? [plan.dlsiteUrl] : []),
            ];
          }
          if (cover) metaPatch.coverImage = cover.fileName;
          metaPatch.dlsite = plan.dlsite;
        }
        cover?.place();
        return scanner.writeRestoredWorkMeta(target, metaPatch);
      },
    );
    return {
      ...mutationResultFromProjectOutcome(
        await scanner.projectPrepared(prepared),
        target.physicalPath,
        root,
      ),
      coverSkipped,
    };
  }

  const { value: prepared, coverSkipped } = await saveWithDlsiteCover(
    { cache: dlsiteDeps.dlsiteCache, coverUrl: plan.coverUrl },
    target.placement,
    root,
    (cover) => {
      cover?.place();
      return scanner.writeNewWorkMeta(target, {
        title: plan.title,
        tags: plan.tags,
        urls: plan.dlsiteUrl ? [plan.dlsiteUrl] : [],
        coverImage: cover?.fileName,
        dlsite: plan.dlsite,
      });
    },
  );
  return {
    ...mutationResultFromProjectOutcome(
      await scanner.projectPrepared(prepared),
      target.physicalPath,
      root,
    ),
    coverSkipped,
  };
}
