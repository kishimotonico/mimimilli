// work entity の API。単一作品の取得・更新と、作品に紐づくリソース（カバー画像・音声・
// ファイル一覧・DLsite メタデータ）を扱う。
// 依存方向: shared/api/http と自 entity の model のみを参照する。

import {
  API_BASE,
  getParsed,
  patchParsed,
  postParsed,
  postVoid,
  putParsed,
  putVoid,
  deleteParsed,
  deleteVoid,
} from "../../shared/api/http";
import {
  workSchema,
  completionResponseSchema,
  type CompletionResponse,
  lastPlayedResponseSchema,
  resumeResponseSchema,
  type ResumeState,
  dlsitePreviewSchema,
  missingWorksCountSchema,
  dlsiteApplyResponseSchema,
  workCreateResponseSchema,
  identityConflictReassignResponseSchema,
  SCAN_CANDIDATE_REGISTER_MAX_PATHS,
  scanCandidatesRegisterRequestSchema,
  scanCandidatesRegisterResponseSchema,
  type DlsiteApplyResponse,
  type DlsiteRegistrationApply,
  type ScanCandidatesRegisterResponse,
  type WorkCreateBodyInput,
  type WorkCreateResponse,
  unregisterMissingWorksResultSchema,
  type Work,
  workBookmarkResultSchema,
  workEditSnapshotSchema,
  workSourceMutationResultSchema,
  workBulkChangeResultSchema,
  workBulkTagResultSchema,
  workBulkTagCountsSchema,
  workBulkUnregisterResultSchema,
  type WorkBookmarkPatch,
  type WorkBookmarkResult,
  type WorkBulkChangeResult,
  type WorkBulkTagResult,
  type WorkBulkUnregisterResult,
  type WorkEditSnapshot,
  type WorkSourceMutationResult,
  type WorkSourcePatchInput,
  type DlsitePreview,
  type DlsiteApplyBodyInput,
  type DlsiteStateUpdateBody,
  type PlayHistory,
  playHistorySchema,
  type PlayRecordBody,
  type ResumeBody,
  type UnregisterMissingWorksResult,
  type WorkspacePath,
  type WorkExpansion,
  type WorkExpansionRequest,
  workExpansionResponseSchema,
} from "@mimimilli/shared";

/** GET /works/:id は存在しない場合404を返す契約。呼び出し側はnull分岐でなくエラー（TanStack QueryのisError等）で扱う */
export async function getWork(id: string, options?: { signal?: AbortSignal }): Promise<Work> {
  return getParsed(workSchema, `/works/${encodeURIComponent(id)}`, options);
}

export async function prepareWorkPlayback(id: string): Promise<Work> {
  return postParsed(workSchema, `/works/${encodeURIComponent(id)}/playback-preparation`);
}

export async function expandWorks(
  works: WorkExpansionRequest["works"],
  options?: { signal?: AbortSignal },
): Promise<WorkExpansion[]> {
  const body: WorkExpansionRequest = { works };
  return (await postParsed(workExpansionResponseSchema, "/works/expansion", body, options)).works;
}

export async function getWorkEditSnapshot(
  id: string,
  options?: { signal?: AbortSignal },
): Promise<WorkEditSnapshot> {
  return getParsed(workEditSnapshotSchema, `/works/${encodeURIComponent(id)}/source`, options);
}

export async function projectWorkSource(path: WorkspacePath): Promise<WorkSourceMutationResult> {
  return postParsed(workSourceMutationResultSchema, "/works/projection", { path });
}

export async function patchWorkSource(
  workId: string,
  body: WorkSourcePatchInput,
): Promise<WorkSourceMutationResult> {
  return patchParsed(workSourceMutationResultSchema, `/works/${encodeURIComponent(workId)}`, body);
}

export async function patchWorkBookmark(
  workId: string,
  body: WorkBookmarkPatch,
): Promise<WorkBookmarkResult> {
  return patchParsed(
    workBookmarkResultSchema,
    `/works/${encodeURIComponent(workId)}/bookmark`,
    body,
  );
}

export function encodeWorkTagPath(tag: string): string {
  return encodeURIComponent(tag);
}

export async function addWorkTag(workId: string, tag: string): Promise<WorkSourceMutationResult> {
  return putParsed(
    workSourceMutationResultSchema,
    `/works/${encodeURIComponent(workId)}/tags/${encodeWorkTagPath(tag)}`,
  );
}

export async function removeWorkTag(
  workId: string,
  tag: string,
): Promise<WorkSourceMutationResult> {
  return deleteParsed(
    workSourceMutationResultSchema,
    `/works/${encodeURIComponent(workId)}/tags/${encodeWorkTagPath(tag)}`,
  );
}

/** 作品をまとめてお気に入りにする／外す。結果は実際に値が変わった作品と失敗した作品 */
export async function bulkSetWorkBookmark(
  ids: readonly string[],
  bookmarked: boolean,
): Promise<WorkBulkChangeResult> {
  return postParsed(workBulkChangeResultSchema, "/works/bulk/bookmark", { ids, bookmarked });
}

/** 作品をまとめてタグを付ける。すでに付いている作品は変わらず、changedIds に入らない */
export async function bulkAddWorkTag(
  ids: readonly string[],
  tag: string,
): Promise<WorkBulkTagResult> {
  return postParsed(workBulkTagResultSchema, "/works/bulk/tags/add", { ids, tag });
}

/** 作品からまとめてタグを外す（元に戻す用）。付いていない作品は changedIds に入らない */
export async function bulkRemoveWorkTag(
  ids: readonly string[],
  tag: string,
): Promise<WorkBulkTagResult> {
  return postParsed(workBulkTagResultSchema, "/works/bulk/tags/remove", { ids, tag });
}

/** 対象の作品のうち、タグごとに付いている作品数（付いていないタグは含まれない） */
export async function getBulkWorkTagCounts(
  ids: readonly string[],
  options?: { signal?: AbortSignal },
): Promise<Record<string, number>> {
  const { counts } = await postParsed(
    workBulkTagCountsSchema,
    "/works/bulk/tag-counts",
    { ids },
    options,
  );
  return counts;
}

/** 作品をまとめて登録解除する。一部失敗しても残りを続け、解除できた作品と失敗した作品を返す */
export async function bulkUnregisterWorks(
  ids: readonly string[],
): Promise<WorkBulkUnregisterResult> {
  return postParsed(workBulkUnregisterResultSchema, "/works/bulk/unregister", { ids });
}

/** フォルダーを作品として登録する */
export async function createWork(body: WorkCreateBodyInput): Promise<WorkCreateResponse> {
  return postParsed(workCreateResponseSchema, "/works", body);
}

export type ScanCandidatesRegisterOutcome = ScanCandidatesRegisterResponse & {
  /** 途中で止まった原因。最後まで送れたらnull */
  interruptedBy: Error | null;
};

/** 上限ごとに分けて順に送る。途中で失敗したらそこで止め、それまでに追加できた分は返す */
export async function registerScanCandidates(
  paths: string[],
  apply: DlsiteRegistrationApply,
): Promise<ScanCandidatesRegisterOutcome> {
  const outcome: ScanCandidatesRegisterOutcome = {
    registered: [],
    failures: [],
    interruptedBy: null,
  };
  for (let start = 0; start < paths.length; start += SCAN_CANDIDATE_REGISTER_MAX_PATHS) {
    try {
      const response = await postParsed(
        scanCandidatesRegisterResponseSchema,
        "/scan/candidates/register",
        scanCandidatesRegisterRequestSchema.parse({
          paths: paths.slice(start, start + SCAN_CANDIDATE_REGISTER_MAX_PATHS),
          apply,
        }),
      );
      outcome.registered.push(...response.registered);
      outcome.failures.push(...response.failures);
    } catch (error) {
      outcome.interruptedBy = error instanceof Error ? error : new Error(String(error));
      break;
    }
  }
  return outcome;
}

export async function reassignIdentityConflict(
  path: WorkspacePath,
): Promise<WorkSourceMutationResult> {
  return postParsed(identityConflictReassignResponseSchema, "/works/identity-conflicts/reassign", {
    path,
  });
}

/** 作品情報ファイルからこの作品だけを読み直して一覧へ反映する */
export async function reloadWork(workId: string): Promise<void> {
  await postVoid(`/works/${encodeURIComponent(workId)}/reload`);
}

/** 作品を登録解除する（DB・メタファイルのみ。物理ファイルは残す） */
export async function deleteWork(workId: string): Promise<void> {
  await deleteVoid(`/works/${encodeURIComponent(workId)}`);
}

/** status === "missing" の作品数（一括登録解除の確認ダイアログ用） */
export async function getMissingWorksCount(options?: { signal?: AbortSignal }): Promise<number> {
  const { count } = await getParsed(missingWorksCountSchema, "/works/missing-count", options);
  return count;
}

/** status === "missing" の作品を一括で登録解除する（DB・メタファイルのみ。物理ファイルは残す） */
export async function unregisterMissingWorks(): Promise<UnregisterMissingWorksResult> {
  return postParsed(unregisterMissingWorksResultSchema, "/works/unregister-missing");
}

/** カバー画像のURLを返す（<img src> で直接使用可）。
 *  version は DTO の cover.version。width を指定すると `?w=` でサムネイル幅を要求する。 */
export function getCoverImageUrl(workId: string, version: string, width?: number): string {
  const params = new URLSearchParams({ v: version });
  if (width !== undefined) params.set("w", String(width));
  return `${API_BASE}/media/cover/${encodeURIComponent(workId)}?${params}`;
}

/** 音声ファイルのURLを返す（<audio src> で直接使用可） */
export function getAudioUrl(workId: string, relativePath: string): string {
  const encoded = relativePath.split("/").map(encodeURIComponent).join("/");
  return `${API_BASE}/media/audio/${encodeURIComponent(workId)}/${encoded}`;
}

/** 時刻 at に再生したと記録し、server に残った最終再生日時を返す */
export async function updateLastPlayed(
  workId: string,
  body: PlayRecordBody,
  signal?: AbortSignal,
): Promise<string> {
  const { lastPlayedAt } = await postParsed(
    lastPlayedResponseSchema,
    `/works/${encodeURIComponent(workId)}/last-played`,
    body,
    signal ? { signal } : undefined,
  );
  return lastPlayedAt;
}

/** 時刻 at に聴き終えたと記録し、server に残った聴了日時と続きからを返す。それより前に決まった続きからは消える */
export async function recordCompletion(
  workId: string,
  body: PlayRecordBody,
  signal?: AbortSignal,
): Promise<CompletionResponse> {
  return postParsed(
    completionResponseSchema,
    `/works/${encodeURIComponent(workId)}/completion`,
    body,
    signal ? { signal } : undefined,
  );
}

/** 時刻 at の続きからを記録し、server に残った続きからを返す */
export async function saveResumePosition(
  workId: string,
  resume: ResumeBody,
  signal?: AbortSignal,
): Promise<ResumeState> {
  return postParsed(
    resumeResponseSchema,
    `/works/${encodeURIComponent(workId)}/resume`,
    resume,
    signal ? { signal } : undefined,
  );
}

/** ページを閉じる間際の POST。ページが消えても届くよう keepalive で送り、結果は待たない */
function postOnPageHide(path: string, body?: unknown): void {
  void fetch(`${API_BASE}/works/${path}`, {
    method: "POST",
    ...(body === undefined
      ? {}
      : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    keepalive: true,
  }).catch(() => {});
}

export function sendResumePositionOnPageHide(workId: string, resume: ResumeBody): void {
  postOnPageHide(`${encodeURIComponent(workId)}/resume`, resume);
}

export function sendCompletionOnPageHide(workId: string, body: PlayRecordBody): void {
  postOnPageHide(`${encodeURIComponent(workId)}/completion`, body);
}

export function sendLastPlayedOnPageHide(workId: string, body: PlayRecordBody): void {
  postOnPageHide(`${encodeURIComponent(workId)}/last-played`, body);
}

/** 再開位置と最後に再生した日時を消し、消す前の値を返す */
export async function clearPlayHistory(workId: string): Promise<PlayHistory> {
  return deleteParsed(playHistorySchema, `/works/${encodeURIComponent(workId)}/play-history`);
}

export async function restorePlayHistory(workId: string, history: PlayHistory): Promise<void> {
  await putVoid(`/works/${encodeURIComponent(workId)}/play-history`, history);
}

/** 結果を待って押す取り直しなので、失敗の記録を無視して取得する */
export async function fetchDlsiteInfo(workId: string): Promise<DlsitePreview> {
  return postParsed(dlsitePreviewSchema, `/dlsite/${encodeURIComponent(workId)}/fetch?force=true`);
}

export async function applyDlsiteInfo(
  workId: string,
  body: DlsiteApplyBodyInput,
): Promise<DlsiteApplyResponse> {
  return postParsed(dlsiteApplyResponseSchema, `/dlsite/${encodeURIComponent(workId)}/apply`, body);
}

export async function updateDlsiteState(
  workId: string,
  body: DlsiteStateUpdateBody,
): Promise<WorkSourceMutationResult> {
  return patchParsed(workSourceMutationResultSchema, `/dlsite/${encodeURIComponent(workId)}`, body);
}
