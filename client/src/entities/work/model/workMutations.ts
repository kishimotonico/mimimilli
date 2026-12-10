// 作品を変更する操作の mutation hook（ADR-0028）。必須キャッシュ更新は hook 定義側の onSuccess が済ませる。
// アンマウント後も必要な画面の後処理（グローバル atom・QueryClient・親コールバック・トースト）は
// mutateAsync を await した後に書き、mutate の呼び出し単位 callback は UI ローカルな state 更新に限る。

import {
  useMutation,
  useQueryClient,
  type QueryClient,
  type QueryKey,
  type UseMutationResult,
} from "@tanstack/react-query";
import type {
  DlsiteApplyBodyInput,
  DlsiteApplyResponse,
  DlsitePreview,
  DlsiteStateUpdateBody,
  PlayHistory,
  DlsiteRegistrationApply,
  NormalizedTag,
  ScanCandidatesResponse,
  UnregisterMissingWorksResult,
  UrlEntry,
  WorkBulkChangeResult,
  WorkBulkTagResult,
  WorkBulkUnregisterResult,
  WorkCreateBodyInput,
  WorkCreateResponse,
  WorkSourceMutationResult,
  WorkspacePath,
} from "@mimimilli/shared";
import {
  addWorkTag,
  applyDlsiteInfo,
  bulkAddWorkTag,
  bulkRemoveWorkTag,
  bulkSetWorkBookmark,
  bulkUnregisterWorks,
  clearPlayHistory,
  createWork,
  deleteWork,
  fetchDlsiteInfo,
  getWorkEditSnapshot,
  patchWorkBookmark,
  patchWorkSource,
  recordCompletion,
  projectWorkSource,
  reassignIdentityConflict,
  registerScanCandidates,
  reloadWork,
  restorePlayHistory,
  type ScanCandidatesRegisterOutcome,
  removeWorkTag,
  unregisterMissingWorks,
  updateDlsiteState,
} from "../api";
import {
  updateCachesAfterBookmark,
  updateCachesAfterBulkBookmark,
  updateCachesAfterBulkBookmarkFailure,
  updateCachesAfterBulkTagChange,
  updateCachesAfterBulkUnregistration,
  updateCachesAfterCompletion,
  updateCachesAfterDlsiteLinkageChange,
  updateCachesAfterDlsiteSyncFetch,
  updateCachesAfterIdentityReassign,
  updateCachesAfterMissingUnregistration,
  updateCachesAfterPlayHistoryChange,
  updateCachesAfterRegistration,
  updateCachesAfterSourceEdit,
  updateCachesAfterPlayHistoryFailure,
  updateCachesAfterSourceEditFailure,
  updateCachesAfterUnregistration,
  updateCachesAfterWorkReload,
} from "./workCacheUpdates";

/** 画面の作り直しをまたいで、進行中の操作を variables で引くためのキー */
export const WORK_MUTATION_KEYS = {
  register: ["work", "register"],
  unregister: ["work", "unregister"],
  reassign: ["work", "reassign"],
} as const;

/** 正本の部分更新（ADR-0025）。変えないフィールドはキー自体を含めない */
type PatchWorkSourceVariables = {
  workId: string;
  sourceRevision: string;
  title?: string;
  /** 全置換。1タグずつの変更は意図コマンド（useAddWorkTagMutation など）で送る */
  tags?: NormalizedTag[];
  urls?: UrlEntry[];
};
export type WorkTagVariables = { workId: string; tag: string };
export type BookmarkWorkVariables = { workId: string; bookmarked: boolean };

type PatchWorkSourceMutation = UseMutationResult<
  WorkSourceMutationResult,
  Error,
  PatchWorkSourceVariables
>;
type WorkTagMutation = UseMutationResult<WorkSourceMutationResult, Error, WorkTagVariables>;
export type BookmarkWorkMutation = UseMutationResult<
  { bookmarked: boolean },
  Error,
  BookmarkWorkVariables
>;
export type UnregisterWorkMutation = UseMutationResult<void, Error, string>;
export type UnregisterMissingWorksMutation = UseMutationResult<
  UnregisterMissingWorksResult,
  Error,
  void
>;

/** 表示中の一覧を画面が自分で新しい値へ揃える契約。queryKey だけ無効化の対象から外れる */
export interface ActiveListCacheHandler {
  queryKey: QueryKey;
  apply: (
    queryClient: QueryClient,
    change: { workId: string; bookmarked: boolean },
  ) => void | Promise<void>;
}

export interface SourceEditMutationOptions {
  /** false なら、編集基準の更新（正本の書き込み）が済んだ時点で解決し、一覧などの取り直しの完了は待たない */
  awaitViews?: boolean;
}

function useSourceEditMutation<TVariables extends { workId: string }>(
  mutationFn: (variables: TVariables) => Promise<WorkSourceMutationResult>,
  { awaitViews = true }: SourceEditMutationOptions = {},
): UseMutationResult<WorkSourceMutationResult, Error, TVariables> {
  const queryClient = useQueryClient();
  return useMutation<WorkSourceMutationResult, Error, TVariables>({
    mutationFn,
    onSuccess: (result) => {
      const views = updateCachesAfterSourceEdit(queryClient, result);
      return awaitViews ? views : undefined;
    },
    onError: (_error, { workId }) => {
      const views = updateCachesAfterSourceEditFailure(queryClient, workId);
      return awaitViews ? views : undefined;
    },
  });
}

export function usePatchWorkSourceMutation(
  options?: SourceEditMutationOptions,
): PatchWorkSourceMutation {
  return useSourceEditMutation<PatchWorkSourceVariables>(
    ({ workId, sourceRevision, title, tags, urls }) =>
      patchWorkSource(workId, { sourceRevision, title, tags, urls }),
    options,
  );
}

/** 編集基準を持たない画面向け。保存直前に最新の sourceRevision を取得して上書きする */
export function useRenameWorkMutation() {
  return useSourceEditMutation<{ workId: string; title: string }>(async ({ workId, title }) => {
    const snapshot = await getWorkEditSnapshot(workId);
    return patchWorkSource(workId, { title, sourceRevision: snapshot.sourceRevision });
  });
}

export function useAddWorkTagMutation(options?: SourceEditMutationOptions): WorkTagMutation {
  return useSourceEditMutation<WorkTagVariables>(
    ({ workId, tag }) => addWorkTag(workId, tag),
    options,
  );
}

export function useRemoveWorkTagMutation(options?: SourceEditMutationOptions): WorkTagMutation {
  return useSourceEditMutation<WorkTagVariables>(
    ({ workId, tag }) => removeWorkTag(workId, tag),
    options,
  );
}

export function useProjectWorkSourceMutation() {
  const queryClient = useQueryClient();
  return useMutation<WorkSourceMutationResult, Error, WorkspacePath>({
    mutationFn: (path) => projectWorkSource(path),
    onSuccess: (result) => updateCachesAfterSourceEdit(queryClient, result),
  });
}

export function useBookmarkWorkMutation(options?: {
  activeList?: ActiveListCacheHandler | null;
}): BookmarkWorkMutation {
  const queryClient = useQueryClient();
  const activeList = options?.activeList ?? null;
  return useMutation<{ bookmarked: boolean }, Error, BookmarkWorkVariables>({
    mutationFn: ({ workId, bookmarked }) => patchWorkBookmark(workId, { bookmarked }),
    onSuccess: async (result, { workId }) => {
      const change = { workId, bookmarked: result.bookmarked };
      await activeList?.apply(queryClient, change);
      await updateCachesAfterBookmark(queryClient, change, activeList?.queryKey ?? null);
    },
    onError: (_error, { workId }) => updateCachesAfterSourceEditFailure(queryClient, workId),
  });
}

/** 再開位置と最後に再生した日時を消す。結果は消す前の値で、取り消しは useRestorePlayHistoryMutation に渡す */
export function useClearPlayHistoryMutation() {
  const queryClient = useQueryClient();
  return useMutation<PlayHistory, Error, string>({
    mutationFn: (workId) => clearPlayHistory(workId),
    onSuccess: (_previous, workId) =>
      updateCachesAfterPlayHistoryChange(queryClient, workId, {
        resume: null,
        lastPlayedAt: null,
        lastCompletedAt: null,
      }),
    onError: (_error, workId) => updateCachesAfterPlayHistoryFailure(queryClient, workId),
  });
}

/** 聴了を記録する。サーバーが聴了日時を書き、同じトランザクションで続きからを消す */
export function useRecordCompletionMutation() {
  const queryClient = useQueryClient();
  return useMutation<string, Error, string>({
    mutationFn: (workId) => recordCompletion(workId),
    onSuccess: (lastCompletedAt, workId) =>
      updateCachesAfterCompletion(queryClient, workId, lastCompletedAt),
    onError: (_error, workId) => updateCachesAfterPlayHistoryFailure(queryClient, workId),
  });
}

export function useRestorePlayHistoryMutation() {
  const queryClient = useQueryClient();
  return useMutation<void, Error, { workId: string; history: PlayHistory }>({
    mutationFn: ({ workId, history }) => restorePlayHistory(workId, history),
    onSuccess: (_data, { workId, history }) =>
      updateCachesAfterPlayHistoryChange(queryClient, workId, history),
    onError: (_error, { workId }) => updateCachesAfterPlayHistoryFailure(queryClient, workId),
  });
}

export function useRegisterWorkMutation() {
  const queryClient = useQueryClient();
  return useMutation<WorkCreateResponse, Error, WorkCreateBodyInput>({
    mutationKey: WORK_MUTATION_KEYS.register,
    mutationFn: (body) => createWork(body),
    onSuccess: () => updateCachesAfterRegistration(queryClient),
  });
}

export type ScanCandidatesRegisterResult = ScanCandidatesRegisterOutcome & {
  /** 追加後に取り直した候補。追加できたものがなく中断もしていない、または取り直せなかったときは null */
  refreshedCandidates: ScanCandidatesResponse | null;
};

export function useRegisterScanCandidatesMutation() {
  const queryClient = useQueryClient();
  return useMutation<
    ScanCandidatesRegisterResult,
    Error,
    { paths: string[]; apply: DlsiteRegistrationApply }
  >({
    mutationFn: async ({ paths, apply }) => {
      const outcome = await registerScanCandidates(paths, apply);
      // 中断した分割の分は、サーバーが一部を登録していても応答が届かず registered に載らない。
      // 中断したときも、候補と作品を取り直す
      const refreshedCandidates =
        outcome.registered.length > 0 || outcome.interruptedBy !== null
          ? await updateCachesAfterRegistration(queryClient)
          : null;
      return { ...outcome, refreshedCandidates };
    },
  });
}

export function useReloadWorkMutation() {
  const queryClient = useQueryClient();
  return useMutation<void, Error, string>({
    mutationFn: (workId) => reloadWork(workId),
    onSuccess: (_data, workId) => updateCachesAfterWorkReload(queryClient, workId),
  });
}

export function useUnregisterWorkMutation(): UnregisterWorkMutation {
  const queryClient = useQueryClient();
  return useMutation<void, Error, string>({
    mutationKey: WORK_MUTATION_KEYS.unregister,
    mutationFn: (workId) => deleteWork(workId),
    onSuccess: (_, workId) => updateCachesAfterUnregistration(queryClient, workId),
  });
}

export type BulkBookmarkWorksVariables = { workIds: readonly string[]; bookmarked: boolean };
export type BulkWorkTagVariables = { workIds: readonly string[]; tag: string };

/** 作品をまとめてお気に入りにする／外す。結果の changedIds が元に戻すの対象 */
export function useBulkBookmarkWorksMutation() {
  const queryClient = useQueryClient();
  return useMutation<WorkBulkChangeResult, Error, BulkBookmarkWorksVariables>({
    mutationFn: ({ workIds, bookmarked }) => bulkSetWorkBookmark(workIds, bookmarked),
    onSuccess: (result, { bookmarked }) =>
      updateCachesAfterBulkBookmark(queryClient, bookmarked, result.changedIds),
    onError: (_error, { workIds }) => updateCachesAfterBulkBookmarkFailure(queryClient, workIds),
  });
}

function useBulkTagMutation(
  mutationFn: (variables: BulkWorkTagVariables) => Promise<WorkBulkTagResult>,
) {
  const queryClient = useQueryClient();
  return useMutation<WorkBulkTagResult, Error, BulkWorkTagVariables>({
    mutationFn,
    onSuccess: (_result, { workIds }) => updateCachesAfterBulkTagChange(queryClient, workIds),
    onError: (_error, { workIds }) => updateCachesAfterBulkTagChange(queryClient, workIds),
  });
}

/** 作品をまとめてタグを付ける。結果の changedIds が元に戻すの対象 */
export function useBulkAddWorkTagMutation() {
  return useBulkTagMutation(({ workIds, tag }) => bulkAddWorkTag(workIds, tag));
}

/** 作品からまとめてタグを外す（元に戻す用） */
export function useBulkRemoveWorkTagMutation() {
  return useBulkTagMutation(({ workIds, tag }) => bulkRemoveWorkTag(workIds, tag));
}

/** 作品をまとめて登録解除する。一部失敗は結果の failedIds で返り、例外にはならない */
export function useBulkUnregisterWorksMutation() {
  const queryClient = useQueryClient();
  return useMutation<WorkBulkUnregisterResult, Error, readonly string[]>({
    mutationFn: (workIds) => bulkUnregisterWorks(workIds),
    onSuccess: (_result, workIds) => updateCachesAfterBulkUnregistration(queryClient, workIds),
    onError: (_error, workIds) => updateCachesAfterBulkUnregistration(queryClient, workIds),
  });
}

export function useUnregisterMissingWorksMutation(): UnregisterMissingWorksMutation {
  const queryClient = useQueryClient();
  return useMutation<UnregisterMissingWorksResult, Error, void>({
    mutationFn: () => unregisterMissingWorks(),
    onSuccess: () => updateCachesAfterMissingUnregistration(queryClient),
    onError: () => updateCachesAfterMissingUnregistration(queryClient),
  });
}

export function useReassignWorkIdentityMutation() {
  const queryClient = useQueryClient();
  return useMutation<WorkSourceMutationResult, Error, WorkspacePath>({
    mutationKey: WORK_MUTATION_KEYS.reassign,
    mutationFn: (path) => reassignIdentityConflict(path),
    onSuccess: (result) => updateCachesAfterIdentityReassign(queryClient, result),
  });
}

export function useUpdateDlsiteLinkageMutation({
  awaitViews = true,
}: SourceEditMutationOptions = {}) {
  const queryClient = useQueryClient();
  return useMutation<
    WorkSourceMutationResult,
    Error,
    { workId: string; body: DlsiteStateUpdateBody }
  >({
    mutationFn: ({ workId, body }) => updateDlsiteState(workId, body),
    onSuccess: (result) => {
      const views = updateCachesAfterDlsiteLinkageChange(queryClient, result);
      return awaitViews ? views : undefined;
    },
  });
}

export function useFetchDlsitePreviewMutation() {
  const queryClient = useQueryClient();
  return useMutation<DlsitePreview, Error, { workId: string; rjCode: string }>({
    mutationFn: ({ workId }) => fetchDlsiteInfo(workId),
    onSettled: (_data, _error, { rjCode }) => updateCachesAfterDlsiteSyncFetch(queryClient, rjCode),
  });
}

export function useApplyDlsiteInfoMutation({ awaitViews = true }: SourceEditMutationOptions = {}) {
  const queryClient = useQueryClient();
  return useMutation<DlsiteApplyResponse, Error, { workId: string; body: DlsiteApplyBodyInput }>({
    mutationFn: ({ workId, body }) => applyDlsiteInfo(workId, body),
    onSuccess: (result) => {
      const views = updateCachesAfterDlsiteLinkageChange(queryClient, result);
      return awaitViews ? views : undefined;
    },
  });
}
