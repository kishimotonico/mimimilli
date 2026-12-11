// 作品を変更する操作ごとの必須キャッシュ更新（ADR-0028）。画面はこの集合を知らずに済むよう、
// 変更の入口は workMutations.ts の hook か、ここの関数を直接呼ぶ。

import { hashKey, type Query, type QueryClient, type QueryKey } from "@tanstack/react-query";
import {
  canonicalDlsiteProductCode,
  type PlayHistory,
  type Resume,
  type ScanCandidatesResponse,
  type Work,
  type WorkEditSnapshot,
  type WorkSourceMutationResult,
} from "@mimimilli/shared";
import { invalidateFresh } from "../../../shared/api/invalidateFresh";
import { WORK_QUERY_KEYS } from "../queryKeys";
import { LIBRARY_QUERY_KEYS } from "../../library/queryKeys";
import { SMART_FOLDER_QUERY_KEYS } from "../../smart-folder/queryKeys";
import { TAG_QUERY_KEYS } from "../../tag/queryKeys";
import { PLAYLIST_QUERY_KEYS } from "../../playlist/queryKeys";
import { FILE_SYSTEM_QUERY_KEYS } from "../../file-system/queryKeys";
import { SCAN_QUERY_KEYS } from "../../scan/queryKeys";
import {
  refreshScanCandidates,
  refreshScanCandidatesQuietly,
  SCAN_CANDIDATES_QUERY_KEY,
} from "../../scan/scanCandidatesCache";

async function invalidateLibraryViews(queryClient: QueryClient): Promise<void> {
  await Promise.all([
    invalidateFresh(queryClient, { queryKey: WORK_QUERY_KEYS.all() }),
    invalidateFresh(queryClient, { queryKey: LIBRARY_QUERY_KEYS.allGroups() }),
    invalidateFresh(queryClient, { queryKey: TAG_QUERY_KEYS.all() }),
    invalidateFresh(queryClient, { queryKey: LIBRARY_QUERY_KEYS.allWorks() }),
    invalidateFresh(queryClient, { queryKey: PLAYLIST_QUERY_KEYS.all() }),
    invalidateSmartFolderCounts(queryClient),
  ]);
}

/** 件数だけを取り直す。定義の一覧と、開いている一覧の並びは動かさない */
function invalidateSmartFolderCounts(queryClient: QueryClient): Promise<void> {
  return invalidateFresh(queryClient, { queryKey: SMART_FOLDER_QUERY_KEYS.counts() });
}

async function invalidateRegistrationViews(
  queryClient: QueryClient,
): Promise<ScanCandidatesResponse | null> {
  const [, , , , candidates] = await Promise.all([
    invalidateLibraryViews(queryClient),
    invalidateFresh(queryClient, { queryKey: FILE_SYSTEM_QUERY_KEYS.directories() }),
    invalidateFresh(queryClient, { queryKey: SCAN_QUERY_KEYS.diagnostics() }),
    invalidateFresh(queryClient, { queryKey: SCAN_QUERY_KEYS.last() }),
    refreshScanCandidatesQuietly(queryClient),
  ]);
  return candidates;
}

function invalidateWorkDetail(queryClient: QueryClient, workId: string): Promise<void> {
  return invalidateFresh(queryClient, { queryKey: WORK_QUERY_KEYS.detail(workId), exact: true });
}

function invalidateAllWorkDetails(queryClient: QueryClient): Promise<void> {
  return invalidateFresh(queryClient, { queryKey: WORK_QUERY_KEYS.allDetails() });
}

function rememberSource(queryClient: QueryClient, snapshot: WorkEditSnapshot): void {
  queryClient.setQueryData(WORK_QUERY_KEYS.source(snapshot.id), snapshot);
}

/** 詳細に載っている正本の値（タイトル・タグ・関連URL）を書き戻す。派生する値は無効化後の取り直しに任せる。
 *  投影が済んでいない（保留の）ときは詳細が古い値のままなので、呼ばない */
function applySourceToDetail(queryClient: QueryClient, snapshot: WorkEditSnapshot): void {
  queryClient.setQueryData<Work>(WORK_QUERY_KEYS.detail(snapshot.id), (prev) =>
    prev ? { ...prev, title: snapshot.title, tags: snapshot.tags, urls: snapshot.urls } : prev,
  );
}

async function updateCachesAfterSourceMutation(
  queryClient: QueryClient,
  result: WorkSourceMutationResult,
): Promise<void> {
  rememberSource(queryClient, result.snapshot);
  if (result.projection.status === "published") applySourceToDetail(queryClient, result.snapshot);
  await Promise.all([
    invalidateWorkDetail(queryClient, result.snapshot.id),
    invalidateLibraryViews(queryClient),
    invalidateFresh(queryClient, { queryKey: SCAN_QUERY_KEYS.diagnostics() }),
  ]);
}

function isWorkListQuery(query: Query): boolean {
  const [root, params] = query.queryKey;
  if (root === LIBRARY_QUERY_KEYS.allWorks()[0]) return true;
  return root === WORK_QUERY_KEYS.all()[0] && typeof params === "object" && params !== null;
}

/** meta 編集（作品ページのその場の編集・タグ追加/削除・インラインタイトル・投影の再試行）の成功後 */
export function updateCachesAfterSourceEdit(
  queryClient: QueryClient,
  result: WorkSourceMutationResult,
): Promise<void> {
  return updateCachesAfterSourceMutation(queryClient, result);
}

/** 正本変更の失敗後。CAS 不一致なら最新の詳細を読み直す */
export function updateCachesAfterSourceEditFailure(
  queryClient: QueryClient,
  workId: string,
): Promise<void> {
  return invalidateWorkDetail(queryClient, workId);
}

/** 再生の準備は作品の境目ごとに走るので、件数の取り直しは待たない */
export function updateCachesAfterPlaybackPrepared(queryClient: QueryClient, work: Work): void {
  queryClient.setQueryData(WORK_QUERY_KEYS.detail(work.id), work);
  void invalidateSmartFolderCounts(queryClient);
}

/** excludedListKey は画面が apply で揃え済みの一覧。その key だけ無効化しない。
 *  お気に入りはグループの値の件数・総時間に効くので値一覧も取り直す（再生は開いている値一覧を動かさないことを優先して取り直さない。ADR-0040「件数」） */
export async function updateCachesAfterBookmark(
  queryClient: QueryClient,
  change: { workId: string; bookmarked: boolean },
  excludedListKey: QueryKey | null = null,
): Promise<void> {
  queryClient.setQueryData<Work>(WORK_QUERY_KEYS.detail(change.workId), (prev) =>
    prev ? { ...prev, bookmarked: change.bookmarked } : prev,
  );
  const excludedHash = excludedListKey === null ? null : hashKey(excludedListKey);
  await Promise.all([
    invalidateFresh(queryClient, {
      predicate: (query) => isWorkListQuery(query) && query.queryHash !== excludedHash,
    }),
    invalidateFresh(queryClient, { queryKey: LIBRARY_QUERY_KEYS.allGroups() }),
    invalidateSmartFolderCounts(queryClient),
  ]);
}

/** 指定した作品の詳細と正本の読み取り（["work", id, ...]）を無効化する */
function invalidateWorksOf(queryClient: QueryClient, workIds: readonly string[]): Promise<void> {
  const targets = new Set(workIds);
  return invalidateFresh(queryClient, {
    predicate: (query) => {
      const [root, id] = query.queryKey;
      return root === WORK_QUERY_KEYS.allDetails()[0] && typeof id === "string" && targets.has(id);
    },
  });
}

/** お気に入りの一括設定の成功後。値が変わった作品の詳細を差し替え、一覧（作品ID一覧を含む）・グループ・件数を取り直す */
export async function updateCachesAfterBulkBookmark(
  queryClient: QueryClient,
  bookmarked: boolean,
  changedIds: readonly string[],
): Promise<void> {
  for (const workId of changedIds) {
    queryClient.setQueryData<Work>(WORK_QUERY_KEYS.detail(workId), (prev) =>
      prev ? { ...prev, bookmarked } : prev,
    );
  }
  await invalidateWorkStateViews(queryClient);
}

/** お気に入りの一括設定が失敗した後。サーバーで一部成立したあと応答だけ失われた場合もあるので、対象の詳細も含めて取り直す */
export async function updateCachesAfterBulkBookmarkFailure(
  queryClient: QueryClient,
  workIds: readonly string[],
): Promise<void> {
  await Promise.all([
    invalidateWorksOf(queryClient, workIds),
    invalidateWorkStateViews(queryClient),
  ]);
}

/** タグの一括付与・解除の後（成功・失敗とも）。正本が変わった作品の詳細・編集基準と、一覧・グループ・タグ・件数を取り直す */
export async function updateCachesAfterBulkTagChange(
  queryClient: QueryClient,
  workIds: readonly string[],
): Promise<void> {
  await Promise.all([
    invalidateWorksOf(queryClient, workIds),
    invalidateLibraryViews(queryClient),
    invalidateFresh(queryClient, { queryKey: SCAN_QUERY_KEYS.diagnostics() }),
  ]);
}

/** 一括の登録解除の後（成功・失敗とも）。解除した作品の詳細も無効化し、開いている詳細が404になって補正が走るようにする */
export async function updateCachesAfterBulkUnregistration(
  queryClient: QueryClient,
  workIds: readonly string[],
): Promise<void> {
  await Promise.all([
    invalidateRegistrationViews(queryClient),
    invalidateWorksOf(queryClient, workIds),
  ]);
}

/** 再生履歴の消去・書き戻しの成功後。詳細は値を直接差し替え、一覧・グループ・件数は取り直す */
export async function updateCachesAfterPlayHistoryChange(
  queryClient: QueryClient,
  workId: string,
  history: PlayHistory,
): Promise<void> {
  queryClient.setQueryData<Work>(WORK_QUERY_KEYS.detail(workId), (prev) =>
    prev
      ? {
          ...prev,
          resume: history.resume,
          lastPlayedAt: history.lastPlayedAt,
          lastCompletedAt: history.lastCompletedAt,
        }
      : prev,
  );
  await invalidateWorkStateViews(queryClient);
}

/** 再生履歴を消せなかった・戻せなかった後。サーバーで成立したあと応答だけ失われた場合もあるので、成功時と同じ集合を取り直す */
export async function updateCachesAfterPlayHistoryFailure(
  queryClient: QueryClient,
  workId: string,
): Promise<void> {
  await Promise.all([
    invalidateWorkDetail(queryClient, workId),
    invalidateWorkStateViews(queryClient),
  ]);
}

function sameResume(a: Resume | null, b: Resume | null): boolean {
  return a === null || b === null
    ? a === b
    : a.variantId === b.variantId && a.trackId === b.trackId && a.offsetSec === b.offsetSec;
}

/** 再開位置の保存が成功した後。詳細の resume を server に残った値へ差し替える。
 *  一覧・グループ・件数は resume を持たないので触らない。同じ値なら書かず、再生中の再描画を避ける */
export function updateCachesAfterResumeSave(
  queryClient: QueryClient,
  workId: string,
  resume: Resume | null,
): void {
  queryClient.setQueryData<Work>(WORK_QUERY_KEYS.detail(workId), (prev) =>
    !prev || sameResume(prev.resume, resume) ? prev : { ...prev, resume },
  );
}

/** 再生中の定期的な再開位置の保存が成功した後。詳細は差し替えず stale にするだけで、開いている作品ページを描き直さない（次の表示で取り直す） */
export function markWorkDetailStaleAfterResumeSave(
  queryClient: QueryClient,
  workId: string,
): Promise<void> {
  return invalidateFresh(queryClient, {
    queryKey: WORK_QUERY_KEYS.detail(workId),
    exact: true,
    refetchType: "none",
  });
}

/** 最終再生の更新が成功した後。詳細の lastPlayedAt をサーバーが決めた値へ差し替え、件数を取り直す。
 *  一覧とグループの値は取り直さず stale にするだけで、再生中に開いている並びを動かさない（次の表示で取り直す） */
export async function updateCachesAfterLastPlayed(
  queryClient: QueryClient,
  workId: string,
  lastPlayedAt: string,
): Promise<void> {
  // 応答の順序が入れ替わっても、古い時刻では書かない（書くと success で fresh 扱いになる）。
  // サーバーは toISOString で書くので、文字列の辞書順が時刻順になる
  const key = WORK_QUERY_KEYS.detail(workId);
  const prev = queryClient.getQueryData<Work>(key);
  if (prev && (prev.lastPlayedAt === null || lastPlayedAt > prev.lastPlayedAt)) {
    // 書くと stale が消える。再開位置の保存で付けた stale は、書いたあとに立て直す。取得が進行中なら、
    // その古い応答が lastPlayedAt を戻して fresh で残らないよう、終わったあとにも stale にする
    const state = queryClient.getQueryState(key);
    const needsStale = state?.isInvalidated === true || state?.fetchStatus === "fetching";
    queryClient.setQueryData<Work>(key, { ...prev, lastPlayedAt });
    if (needsStale) await markWorkDetailStaleAfterResumeSave(queryClient, workId);
  }
  await Promise.all([
    invalidateFresh(queryClient, { predicate: isWorkListQuery, refetchType: "none" }),
    invalidateFresh(queryClient, {
      queryKey: LIBRARY_QUERY_KEYS.allGroups(),
      refetchType: "none",
    }),
    invalidateSmartFolderCounts(queryClient),
  ]);
}

/** 聴了の記録が成功した後。詳細の lastCompletedAt をサーバーが決めた値へ、resume を渡されたら server に残った値へ差し替える
 *  （resume を省くと触らない）。一覧は stale にするだけで、聴き終えた直後に開いている並びを動かさない（次の表示で取り直す）。
 *  グループと件数は聴了に依らないので触らない */
export async function updateCachesAfterCompletion(
  queryClient: QueryClient,
  workId: string,
  completion: { lastCompletedAt: string; resume?: Resume | null },
): Promise<void> {
  const { lastCompletedAt, resume } = completion;
  const key = WORK_QUERY_KEYS.detail(workId);
  const prev = queryClient.getQueryData<Work>(key);
  const completedLater =
    prev !== undefined && (prev.lastCompletedAt === null || lastCompletedAt > prev.lastCompletedAt);
  const resumeChanged =
    prev !== undefined && resume !== undefined && !sameResume(prev.resume, resume);
  if (prev && (completedLater || resumeChanged)) {
    const state = queryClient.getQueryState(key);
    const needsStale = state?.isInvalidated === true || state?.fetchStatus === "fetching";
    queryClient.setQueryData<Work>(key, {
      ...prev,
      ...(completedLater ? { lastCompletedAt } : {}),
      ...(resumeChanged ? { resume } : {}),
    });
    if (needsStale) await markWorkDetailStaleAfterResumeSave(queryClient, workId);
  }
  await invalidateFresh(queryClient, { predicate: isWorkListQuery, refetchType: "none" });
}

async function invalidateWorkStateViews(queryClient: QueryClient): Promise<void> {
  await Promise.all([
    invalidateFresh(queryClient, { predicate: isWorkListQuery }),
    invalidateFresh(queryClient, { queryKey: LIBRARY_QUERY_KEYS.allGroups() }),
    invalidateSmartFolderCounts(queryClient),
  ]);
}

/** 登録（候補一括・Files 単体）の成功後。取り直した候補を返す。取り直せなかったときは null */
export async function updateCachesAfterRegistration(
  queryClient: QueryClient,
): Promise<ScanCandidatesResponse | null> {
  const [candidates] = await Promise.all([
    invalidateRegistrationViews(queryClient),
    invalidateAllWorkDetails(queryClient),
  ]);
  return candidates;
}

export async function updateCachesAfterLibraryScan(queryClient: QueryClient): Promise<void> {
  await Promise.all([
    invalidateRegistrationViews(queryClient),
    invalidateAllWorkDetails(queryClient),
  ]);
}

/** 解除した作品の詳細も無効化し、開いている詳細が404になって補正（選択解除・作品ページからの退避）が走るようにする */
export async function updateCachesAfterUnregistration(
  queryClient: QueryClient,
  workId: string,
): Promise<void> {
  await Promise.all([
    invalidateRegistrationViews(queryClient),
    invalidateWorkDetail(queryClient, workId),
  ]);
}

/** 作品単位の読み直し（データ不整合の解消）の成功後 */
export async function updateCachesAfterWorkReload(
  queryClient: QueryClient,
  workId: string,
): Promise<void> {
  await Promise.all([
    invalidateRegistrationViews(queryClient),
    invalidateWorkDetail(queryClient, workId),
    invalidateFresh(queryClient, { queryKey: WORK_QUERY_KEYS.source(workId), exact: true }),
  ]);
}

export async function updateCachesAfterMissingUnregistration(
  queryClient: QueryClient,
): Promise<void> {
  await Promise.all([
    invalidateRegistrationViews(queryClient),
    invalidateAllWorkDetails(queryClient),
  ]);
}

export async function updateCachesAfterIdentityReassign(
  queryClient: QueryClient,
  result: WorkSourceMutationResult,
): Promise<void> {
  rememberSource(queryClient, result.snapshot);
  await Promise.all([
    invalidateAllWorkDetails(queryClient),
    invalidateRegistrationViews(queryClient),
  ]);
}

/** DLsite 単体（コード保存・連携しない切替・情報適用）の成功後 */
export function updateCachesAfterDlsiteLinkageChange(
  queryClient: QueryClient,
  result: WorkSourceMutationResult,
): Promise<void> {
  return updateCachesAfterSourceMutation(queryClient, result);
}

function isWorkDetailQuery(query: Query): boolean {
  const key = query.queryKey;
  return key[0] === WORK_QUERY_KEYS.allDetails()[0] && key.length === 2;
}

/** DLsite取得ジョブの終端後。同じRJコードの作品の詳細と、ライブラリ一覧（RJコードで絞れないので一式）を無効化する */
export async function updateCachesAfterDlsiteFetch(
  queryClient: QueryClient,
  productCodes: readonly string[],
): Promise<void> {
  if (productCodes.length === 0) return;
  const codes = new Set(productCodes.map(canonicalDlsiteProductCode));
  await Promise.all([
    invalidateFresh(queryClient, {
      predicate: (query) => {
        if (!isWorkDetailQuery(query)) return false;
        const rjCode = (query.state.data as Work | undefined)?.dlsite?.rjCode;
        return typeof rjCode === "string" && codes.has(canonicalDlsiteProductCode(rjCode));
      },
    }),
    invalidateLibraryViews(queryClient),
    invalidateFresh(queryClient, { queryKey: SCAN_QUERY_KEYS.diagnostics() }),
  ]);
}

/** DLsiteの同期取得（作品ページの取得・Filesの取得）の終了後。成否にかかわらず、同じRJコードの作品を無効化し、
 *  キャッシュ済みの候補一覧にそのRJコードの候補があるときだけ候補一覧を取り直す */
export async function updateCachesAfterDlsiteSyncFetch(
  queryClient: QueryClient,
  rjCode: string,
): Promise<void> {
  const code = canonicalDlsiteProductCode(rjCode);
  const cached =
    queryClient.getQueryData<ScanCandidatesResponse>(SCAN_CANDIDATES_QUERY_KEY)?.candidates ?? [];
  const hasCandidate = cached.some(
    (candidate) =>
      candidate.rjCode !== null && canonicalDlsiteProductCode(candidate.rjCode) === code,
  );
  await Promise.allSettled([
    hasCandidate ? refreshScanCandidates(queryClient) : Promise.resolve(),
    updateCachesAfterDlsiteFetch(queryClient, [rjCode]),
  ]);
}
