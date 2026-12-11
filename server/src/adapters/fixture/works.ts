import { posix } from "node:path";
import {
  META_FILE_NAME,
  japaneseSortKey,
  isAudioFileName,
  isWithinRoot,
  META_SIDECAR_SUFFIX,
  planDlsiteRegistration,
  relativeWithinRoot,
  sidecarMetaFileName,
  tagEquals,
  unresolvedWorkPhysicalPath,
  workPlacementOf,
  type NormalizedTag,
} from "@mimimilli/shared";
import type {
  DataIntegrityWarning,
  IdentityConflictReassignBody,
  PlayHistory,
  Work,
  WorkBookmarkPatch,
  WorkBookmarkResult,
  WorkBulkChangeResult,
  WorkBulkTagResult,
  WorkBulkUnregisterResult,
  WorkCreateBody,
  WorkEditSnapshot,
  WorkExpansion,
  WorkExpansionRequest,
  WorkRegisterPreview,
  WorkCreateResponse,
  WorkSourceMutationResult,
  WorkSourcePatch,
  WorkspacePath,
  UnregisterMissingWorksResult,
} from "@mimimilli/shared";
import { SourceChangedError } from "../../errors.ts";
import type { WorkAdapter } from "../../adapter/work.ts";
import { buildPathCounts } from "../../core/groupValues.ts";
import { lookupFromWorks, lookupKeys, matchUnder } from "../../core/libraryLookup.ts";
import { removeIdentityConflictPath } from "../../core/identityConflicts.ts";
import { fileRegisterNaming, folderRegisterNaming } from "../../core/workRegisterPreview.ts";
import { validateResumeRequest } from "../../core/resumeValidation.ts";
import {
  applyCompletion,
  applyLastPlayed,
  applyResume,
  type PlayRecordState,
} from "../../core/playRecordRules.ts";
import { expandRequestedWorks } from "../../core/workExpansion.ts";
import { assertRegistrationAllowed } from "../../core/workRegistrationGuard.ts";
import {
  countWorksByConditions,
  groupPathCountsByCondition,
  groupWorksByCondition,
  queryWorkIdsByCondition,
  queryWorksByCondition,
} from "../../core/conditionQuery.ts";
import { toWorksPage } from "../../core/worksQuery.ts";
import { buildFullWorkFromState, checkWorkPlacement, fixtureRelativePath } from "./playback.ts";
import { normalizeFsPath } from "./fsResolve.ts";
import { metaPathOfTarget } from "./identityConflictPaths.ts";
import {
  composeWorks,
  applyFixtureCachedCover,
  copyWorkState,
  coverColumnsOf,
  dlsiteLinkageOf,
  fixtureUsableDlsite,
  removeWorks,
  setDlsiteLinkage,
  type FixtureState,
  requireFixtureRoot,
} from "./state.ts";
import type { FixtureWorkRecord } from "./data.ts";

export function fixtureRevisionOf(state: FixtureState, workId: string): string {
  return state.sourceRevisions.get(workId) ?? "fixture";
}

export function bumpFixtureRevision(state: FixtureState, workId: string): string {
  state.sourceRevisionSeq += 1;
  const token = `fixture-${state.sourceRevisionSeq}`;
  state.sourceRevisions.set(workId, token);
  return token;
}

export function requireFixtureRevision(
  state: FixtureState,
  workId: string,
  expected: string,
): void {
  if (fixtureRevisionOf(state, workId) !== expected) throw new SourceChangedError();
}

export function fixtureEditSnapshot(
  state: FixtureState,
  work: FixtureWorkRecord,
): WorkEditSnapshot {
  return {
    sourceRevision: fixtureRevisionOf(state, work.id),
    id: work.id,
    physicalPath: work.physicalPath,
    relativePath: fixtureRelativePath(state, work),
    title: work.title,
    tags: work.tags,
    urls: work.urls,
    coverImage: coverColumnsOf(state, work.id).image,
    dlsite: dlsiteLinkageOf(state, work.id),
  };
}

export function fixtureSourceMutation(
  state: FixtureState,
  work: FixtureWorkRecord,
): WorkSourceMutationResult {
  bumpFixtureRevision(state, work.id);
  return { snapshot: fixtureEditSnapshot(state, work), projection: { status: "published" } };
}

/** 登録解除対象workのroot相対pathをidentity_conflict診断から外す。対象がroot配下になければ何もしない。 */
function removeIdentityConflictForWork(state: FixtureState, workId: string): void {
  const work = state.works.find((candidate) => candidate.id === workId);
  if (!work) return;
  const workPath = unresolvedWorkPhysicalPath(workPlacementOf(work.metaPath));
  const path = relativeWithinRoot(workPath, requireFixtureRoot(state));
  if (path === null) return;
  state.identityConflicts = removeIdentityConflictPath(state.identityConflicts, workId, path);
}

/** fixtureには実体のファイルシステムが無いため、登録の境界ではパス名で形式を決める */
function registrationMetaPath(target: string): string {
  const name = posix.basename(target);
  return isAudioFileName(name)
    ? posix.join(posix.dirname(target), sidecarMetaFileName(name))
    : posix.join(target, META_FILE_NAME);
}

export function createWorkMethods(state: FixtureState): WorkAdapter {
  async function getWorkRegisterPreview(path: WorkspacePath): Promise<WorkRegisterPreview | null> {
    const rootAbs = normalizeFsPath(requireFixtureRoot(state));
    const target = normalizeFsPath(`${rootAbs}/${path}`);
    if (!isWithinRoot(target, rootAbs)) return null;
    const name = target.split("/").filter(Boolean).pop() ?? target;
    const isFile = workPlacementOf(registrationMetaPath(target)).kind === "audio-file";
    const descendants = isFile
      ? []
      : state.works.filter(
          (work) => work.physicalPath.startsWith(`${target}/`) && work.physicalPath !== target,
        );
    const ancestorRegistered = state.works.some((work) => {
      if (workPlacementOf(work.metaPath).kind === "audio-file") return false;
      return target === work.physicalPath || target.startsWith(`${work.physicalPath}/`);
    });
    const naming = isFile ? fileRegisterNaming(name) : folderRegisterNaming(name);
    return {
      ...naming,
      tags: [],
      descendantWorkCount: descendants.length,
      alreadyRegistered:
        state.works.some((work) => work.physicalPath === target) || (isFile && ancestorRegistered),
      orphanedMeta: false,
    };
  }

  function changeWorkTag(
    id: string,
    tag: NormalizedTag,
    mode: "add" | "remove",
  ): { result: WorkSourceMutationResult | null; changed: boolean } {
    const work = state.works.find((candidate) => candidate.id === id);
    if (!work) return { result: null, changed: false };
    const has = work.tags.some((existing) => tagEquals(existing, tag));
    if (has === (mode === "add")) {
      return {
        result: { snapshot: fixtureEditSnapshot(state, work), projection: { status: "published" } },
        changed: false,
      };
    }
    work.tags =
      mode === "add"
        ? [...work.tags, tag]
        : work.tags.filter((existing) => !tagEquals(existing, tag));
    return { result: fixtureSourceMutation(state, work), changed: true };
  }

  function bulkChangeWorkTag(
    ids: readonly string[],
    tag: NormalizedTag,
    mode: "add" | "remove",
  ): WorkBulkTagResult {
    const changedIds: string[] = [];
    const failedIds: string[] = [];
    for (const id of ids) {
      const { result, changed } = changeWorkTag(id, tag, mode);
      if (!result) failedIds.push(id);
      else if (changed) changedIds.push(id);
    }
    return { changedIds, failedIds, pendingIds: [] };
  }

  function applyPlayRecord(
    id: string,
    apply: (record: PlayRecordState) => PlayRecordState,
  ): PlayRecordState | null {
    const work = state.works.find((w) => w.id === id);
    if (!work) return null;
    const next = apply({
      lastPlayedAt: work.lastPlayedAt,
      lastCompletedAt: work.lastCompletedAt,
      resume: state.resumes.get(id) ?? null,
      resumeRecordedAt: state.resumeRecordedAt.get(id) ?? null,
    });
    work.lastPlayedAt = next.lastPlayedAt;
    work.lastCompletedAt = next.lastCompletedAt;
    if (next.resume) state.resumes.set(id, next.resume);
    else state.resumes.delete(id);
    if (next.resumeRecordedAt !== null) state.resumeRecordedAt.set(id, next.resumeRecordedAt);
    else state.resumeRecordedAt.delete(id);
    return next;
  }

  return {
    async queryWorks(query, ctx) {
      return toWorksPage(
        queryWorksByCondition(composeWorks(state), query, ctx),
        requireFixtureRoot(state),
      );
    },

    async groupWorks(query, ctx) {
      return groupWorksByCondition(composeWorks(state), query, ctx);
    },
    async groupPathCounts(query, ctx) {
      return groupPathCountsByCondition(composeWorks(state), query, ctx);
    },

    async lookupLibrary(q) {
      const works = composeWorks(state);
      const keys = lookupKeys(q);
      const under = `${keys.key}/`;
      return {
        under: matchUnder(
          keys,
          state.tagPrefixes,
          works.some((work) => work.tags.some((tag) => japaneseSortKey(tag).startsWith(under))),
          () => buildPathCounts(works.map((work) => work.tags)),
        ),
        ...lookupFromWorks(works, keys),
      };
    },

    async countByConditions(conditions, ctx) {
      return countWorksByConditions(composeWorks(state), conditions, ctx);
    },

    getWorkRegisterPreview,

    async getWork(id: string): Promise<Work | null> {
      const work = state.works.find((w) => w.id === id);
      return work ? buildFullWorkFromState(state, work) : null;
    },

    async expandWorks(requests: WorkExpansionRequest["works"]): Promise<WorkExpansion[]> {
      return expandRequestedWorks(requests, (workId) => {
        const work = state.works.find((candidate) => candidate.id === workId);
        return work ? buildFullWorkFromState(state, work) : null;
      });
    },

    async prepareWorkPlayback(id: string): Promise<Work | null> {
      const work = state.works.find((w) => w.id === id);
      return work ? buildFullWorkFromState(state, work) : null;
    },

    async createWork(body: WorkCreateBody): Promise<WorkCreateResponse | null> {
      const preview = await getWorkRegisterPreview(body.path);
      if (!preview) return null;
      const rootAbs = normalizeFsPath(requireFixtureRoot(state));
      const workDir = normalizeFsPath(`${rootAbs}/${body.path}`);
      const metaPath = registrationMetaPath(workDir);
      const isFile = workPlacementOf(metaPath).kind === "audio-file";
      assertRegistrationAllowed({
        alreadyRegistered: preview.alreadyRegistered,
        descendantWorkCount: preview.descendantWorkCount,
        kind: isFile ? "file" : "folder",
      });
      const now = new Date().toISOString();
      const rjCode = body.rjCode === "" ? null : body.rjCode;
      const plan = planDlsiteRegistration({
        rjCode,
        info: rjCode ? (fixtureUsableDlsite(state, rjCode)?.info ?? null) : null,
        title: body.title,
        tags: body.tags,
        apply: { title: false, tags: false, cover: body.applyCover, url: body.applyUrl },
      });
      const work: FixtureWorkRecord = {
        id: crypto.randomUUID(),
        title: body.title,
        cover: null,
        status: "ok",
        physicalPath: workDir,
        metaPath,
        totalDurationSec: 0,
        trackCount: isFile ? 1 : 0,
        addedAt: now,
        errorMessage: null,
        urls: plan.dlsiteUrl ? [plan.dlsiteUrl] : [],
        tags: plan.tags,
        bookmarked: false,
        lastPlayedAt: null,
        lastCompletedAt: null,
      };
      const coverSkipped = applyFixtureCachedCover(state, work, plan.coverUrl);
      const registered = checkWorkPlacement(state, work);
      state.works.push(registered);
      state.sourceRevisions.set(work.id, "fixture");
      setDlsiteLinkage(state, work.id, plan.dlsite);
      return {
        snapshot: fixtureEditSnapshot(state, registered),
        projection: { status: "published" },
        coverSkipped,
      };
    },

    async reassignIdentityConflict(
      body: IdentityConflictReassignBody,
    ): Promise<WorkSourceMutationResult | null> {
      const diagnostic = state.identityConflicts.find((candidate) =>
        candidate.paths.includes(body.path),
      );
      if (!diagnostic) return null;
      const owner = state.works.find((candidate) => candidate.id === diagnostic.workId);
      const rootAbs = normalizeFsPath(requireFixtureRoot(state));
      const target = normalizeFsPath(`${rootAbs}/${body.path}`);
      const metaPath = metaPathOfTarget(target);
      const newId = crypto.randomUUID();
      const placementOf = (conflictTarget: string) => {
        const conflictMetaPath = metaPathOfTarget(conflictTarget);
        const isFolder = workPlacementOf(conflictMetaPath).kind === "folder";
        return {
          metaPath: conflictMetaPath,
          physicalPath: isFolder
            ? conflictTarget
            : posix.join(
                posix.dirname(conflictTarget),
                owner
                  ? posix.basename(owner.physicalPath)
                  : `${posix.basename(conflictTarget, META_SIDECAR_SUFFIX)}.mp3`,
              ),
        };
      };
      const template: FixtureWorkRecord = owner ?? {
        id: newId,
        title: posix.basename(target, META_SIDECAR_SUFFIX),
        cover: null,
        status: "ok",
        physicalPath: target,
        metaPath,
        totalDurationSec: 0,
        trackCount: workPlacementOf(metaPath).kind === "folder" ? 0 : 1,
        addedAt: new Date().toISOString(),
        errorMessage: null,
        urls: [],
        tags: [],
        bookmarked: false,
        lastPlayedAt: null,
        lastCompletedAt: null,
      };
      const reassigned = checkWorkPlacement(state, {
        ...template,
        id: newId,
        ...placementOf(target),
        bookmarked: false,
        lastPlayedAt: null,
        lastCompletedAt: null,
      });
      if (owner) copyWorkState(state, diagnostic.workId, newId);
      state.sourceRevisions.set(newId, "fixture");
      if (owner && metaPath === owner.metaPath) {
        // 旧IDの行は、旧IDを宣言している残りのメタファイルへ移る。無ければ行方不明（realと同じ）
        const remaining = diagnostic.paths.find((path) => path !== body.path);
        if (remaining) {
          const moved = checkWorkPlacement(state, {
            ...owner,
            ...placementOf(normalizeFsPath(`${rootAbs}/${remaining}`)),
          });
          state.works = state.works.map((work) => (work === owner ? moved : work));
        } else {
          // 旧IDを宣言するメタファイルが残っていないので、次のスキャンと同じく行方不明にする
          owner.status = "missing";
          owner.errorMessage = null;
        }
      }
      state.works.push(reassigned);
      state.identityConflicts = removeIdentityConflictPath(
        state.identityConflicts,
        diagnostic.workId,
        body.path,
      );
      return {
        snapshot: fixtureEditSnapshot(state, reassigned),
        projection: { status: "published" },
      };
    },

    async projectWorkSource(path: WorkspacePath): Promise<WorkSourceMutationResult | null> {
      const rootAbs = normalizeFsPath(requireFixtureRoot(state));
      const target = normalizeFsPath(`${rootAbs}/${path}`);
      if (!isWithinRoot(target, rootAbs)) return null;
      const work = state.works.find((candidate) => candidate.physicalPath === target);
      if (!work) return null;
      return { snapshot: fixtureEditSnapshot(state, work), projection: { status: "published" } };
    },

    async reloadWork(id: string): Promise<boolean> {
      const warning = state.dataIntegrityWarning;
      if (warning?.skippedWorkIds.includes(id)) {
        const rest = warning.skippedWorkIds.filter((skipped) => skipped !== id);
        state.dataIntegrityWarning = rest.length
          ? { skippedCount: rest.length, skippedWorkIds: rest }
          : undefined;
        return true;
      }
      return state.works.some((w) => w.id === id);
    },

    async deleteWork(id: string): Promise<boolean> {
      if (!state.works.some((w) => w.id === id)) return false;
      removeIdentityConflictForWork(state, id);
      removeWorks(state, new Set([id]));
      return true;
    },

    async getWorkStatuses(ids: readonly string[]): Promise<Map<string, Work["status"]>> {
      const wanted = new Set(ids);
      const statuses = new Map<string, Work["status"]>(
        state.works.filter((work) => wanted.has(work.id)).map((work) => [work.id, work.status]),
      );
      // データ不整合で一覧から除かれた作品も、catalogには存在する
      for (const id of state.dataIntegrityWarning?.skippedWorkIds ?? []) {
        if (wanted.has(id) && !statuses.has(id)) statuses.set(id, "error");
      }
      return statuses;
    },

    async countMissingWorks(): Promise<number> {
      return state.works.filter((w) => w.status === "missing").length;
    },

    async unregisterMissingWorks(): Promise<UnregisterMissingWorksResult> {
      const missingIds = new Set(
        state.works.filter((w) => w.status === "missing").map((w) => w.id),
      );
      for (const id of missingIds) removeIdentityConflictForWork(state, id);
      removeWorks(state, missingIds);
      return { deletedCount: missingIds.size, failedCount: 0 };
    },

    async getWorkEditSnapshot(id: string): Promise<WorkEditSnapshot | null> {
      const work = state.works.find((candidate) => candidate.id === id);
      return work ? fixtureEditSnapshot(state, work) : null;
    },

    async patchWorkSource(
      id: string,
      patch: WorkSourcePatch,
    ): Promise<WorkSourceMutationResult | null> {
      const work = state.works.find((candidate) => candidate.id === id);
      if (!work) return null;
      requireFixtureRevision(state, id, patch.sourceRevision);
      if (patch.title !== undefined) work.title = patch.title;
      if (patch.tags !== undefined) work.tags = patch.tags;
      if (patch.urls !== undefined) work.urls = patch.urls;
      return fixtureSourceMutation(state, work);
    },

    async patchWorkBookmark(
      id: string,
      patch: WorkBookmarkPatch,
    ): Promise<WorkBookmarkResult | null> {
      const work = state.works.find((candidate) => candidate.id === id);
      if (!work) return null;
      work.bookmarked = patch.bookmarked;
      return { bookmarked: patch.bookmarked };
    },

    async addWorkTag(id: string, tag: NormalizedTag): Promise<WorkSourceMutationResult | null> {
      return changeWorkTag(id, tag, "add").result;
    },

    async removeWorkTag(id: string, tag: NormalizedTag): Promise<WorkSourceMutationResult | null> {
      return changeWorkTag(id, tag, "remove").result;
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
      const changedIds: string[] = [];
      const failedIds: string[] = [];
      for (const id of ids) {
        const work = state.works.find((candidate) => candidate.id === id);
        if (!work) failedIds.push(id);
        else if (work.bookmarked !== bookmarked) {
          work.bookmarked = bookmarked;
          changedIds.push(id);
        }
      }
      return { changedIds, failedIds };
    },

    async bulkUnregisterWorks(ids: readonly string[]): Promise<WorkBulkUnregisterResult> {
      const existing = new Set(state.works.map((work) => work.id));
      const deletedIds = ids.filter((id) => existing.has(id));
      for (const id of deletedIds) removeIdentityConflictForWork(state, id);
      removeWorks(state, new Set(deletedIds));
      return { deletedIds, failedIds: ids.filter((id) => !existing.has(id)) };
    },

    async countWorkTags(ids: readonly string[]): Promise<Record<string, number>> {
      const wanted = new Set(ids);
      const counts = new Map<string, number>();
      for (const work of state.works) {
        if (!wanted.has(work.id)) continue;
        for (const tag of work.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
      return Object.fromEntries(counts);
    },

    async listWorkIds(query, ctx) {
      return queryWorkIdsByCondition(composeWorks(state), query, ctx);
    },

    async saveResume(id: string, body: import("@mimimilli/shared").ResumeBody): Promise<boolean> {
      const work = state.works.find((w) => w.id === id);
      if (!work) return false;
      const fullWork = buildFullWorkFromState(state, work);
      const variant = fullWork.variants.find((candidate) => candidate.id === body.variantId);
      const track = variant?.tracks.find((candidate) => candidate.id === body.trackId);
      validateResumeRequest(track ? { durationSec: track.durationSec } : null, body.offsetSec);
      const { at, ...resume } = body;
      applyPlayRecord(id, (record) => applyResume(record, resume, at));
      return true;
    },

    async touchLastPlayed(id: string, at: string): Promise<string | null> {
      return applyPlayRecord(id, (record) => applyLastPlayed(record, at))?.lastPlayedAt ?? null;
    },

    async recordCompletion(id: string, at: string): Promise<string | null> {
      return applyPlayRecord(id, (record) => applyCompletion(record, at))?.lastCompletedAt ?? null;
    },

    async clearPlayHistory(id: string) {
      const work = state.works.find((w) => w.id === id);
      if (!work) return null;
      const previous = {
        resume: state.resumes.get(id) ?? null,
        lastPlayedAt: work.lastPlayedAt,
        lastCompletedAt: work.lastCompletedAt,
      };
      state.resumes.delete(id);
      state.resumeRecordedAt.delete(id);
      work.lastPlayedAt = null;
      work.lastCompletedAt = null;
      return previous;
    },

    async restorePlayHistory(id: string, history: PlayHistory) {
      const work = state.works.find((w) => w.id === id);
      if (!work) return false;
      if (history.resume) {
        const fullWork = buildFullWorkFromState(state, work);
        const variant = fullWork.variants.find((p) => p.id === history.resume?.variantId);
        const track = variant?.tracks.find((t) => t.id === history.resume?.trackId);
        validateResumeRequest(
          track ? { durationSec: track.durationSec } : null,
          history.resume.offsetSec,
        );
        state.resumes.set(id, history.resume);
      } else {
        state.resumes.delete(id);
      }
      state.resumeRecordedAt.delete(id);
      work.lastPlayedAt = history.lastPlayedAt;
      work.lastCompletedAt = history.lastCompletedAt;
      return true;
    },

    async listTags(): Promise<string[]> {
      return [...new Set(state.works.flatMap((w) => w.tags))].sort();
    },

    async exportLibrary(): Promise<{ data: string; dataIntegrityWarning?: DataIntegrityWarning }> {
      return {
        data: JSON.stringify({ version: 1, works: composeWorks(state) }, null, 2),
        ...(state.dataIntegrityWarning ? { dataIntegrityWarning: state.dataIntegrityWarning } : {}),
      };
    },
  };
}
