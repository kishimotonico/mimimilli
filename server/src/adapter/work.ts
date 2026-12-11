import type {
  GroupValueItem,
  LibraryLookupResponse,
  Condition,
  DataIntegrityWarning,
  IdentityConflictReassignBody,
  NormalizedTag,
  PathCount,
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
  WorkIdsResponse,
  WorkRegisterPreview,
  WorkSourceMutationResult,
  WorkSourcePatch,
  WorkspacePath,
  WorksPage,
  UnregisterMissingWorksResult,
} from "@mimimilli/shared";
import type { PlayRecordState } from "../core/playRecordRules.ts";
import type {
  ConditionGroupQuery,
  ConditionWorkIdsQuery,
  ConditionWorksQuery,
  EvalContext,
} from "./condition.ts";

export interface WorkAdapter {
  /** 条件の木に一致する作品の一覧（ADR-0040）。now は route が1リクエストにつき1回作る */
  queryWorks(query: ConditionWorksQuery, ctx: EvalContext): Promise<WorksPage>;
  /** 条件に一致する作品を、グループ分けの値ごとに集計する */
  groupWorks(query: ConditionGroupQuery, ctx: EvalContext): Promise<GroupValueItem[]>;
  /** 条件に一致する作品のタグから、パスごと（`cv` など）の作品数を求める。同じ作品は1回だけ数える */
  groupPathCounts(query: ConditionGroupQuery, ctx: EvalContext): Promise<PathCount[]>;
  /** パレットの候補。タグ（部分一致・全作品での件数の多い順）・作品（RJ の完全一致 → タイトルの前方一致 → 部分一致）・入力が当たるパス/prefix（under）。q は trim 済みで空でない */
  lookupLibrary(q: string): Promise<LibraryLookupResponse>;
  /** 条件ごとの一致件数。入力と同じ順で返す */
  countByConditions(conditions: Condition[], ctx: EvalContext): Promise<number[]>;
  getWorkRegisterPreview(path: WorkspacePath): Promise<WorkRegisterPreview | null>;
  createWork(body: WorkCreateBody): Promise<WorkCreateResponse | null>;
  reassignIdentityConflict(
    body: IdentityConflictReassignBody,
  ): Promise<WorkSourceMutationResult | null>;
  projectWorkSource(path: WorkspacePath): Promise<WorkSourceMutationResult | null>;
  /** 作品情報ファイルからこの作品だけを読み直して catalog を作り直す。存在しなければ false。直らないときは例外 */
  reloadWork(id: string): Promise<boolean>;
  /** 作品を DB とメタファイルから削除する。物理ファイルは触らない。存在しなければ false */
  deleteWork(id: string): Promise<boolean>;
  /** status === "missing" の作品数 */
  countMissingWorks(): Promise<number>;
  listMissingWorkIds(): Promise<string[]>;
  /** status === "missing" の作品を全件登録解除する。一部失敗しても残りを続行する */
  unregisterMissingWorks(): Promise<UnregisterMissingWorksResult>;
  /** 指定IDのうち、いま存在する作品のstatus。存在しないIDは含まない */
  getWorkStatuses(ids: readonly string[]): Promise<Map<string, Work["status"]>>;
  getWork(id: string): Promise<Work | null>;
  /** キューへ入れる展開に要る事実。catalog だけを読み、ファイルは確かめない。要求と同じ順で返す */
  expandWorks(requests: WorkExpansionRequest["works"]): Promise<WorkExpansion[]>;
  /** 再生準備。対象作品を live probe し、総時間を catalog へ公開する。存在しなければ null */
  prepareWorkPlayback(id: string): Promise<Work | null>;
  getWorkEditSnapshot(id: string): Promise<WorkEditSnapshot | null>;
  /** 正本の部分更新。存在しなければ null */
  patchWorkSource(id: string, patch: WorkSourcePatch): Promise<WorkSourceMutationResult | null>;
  patchWorkBookmark(id: string, patch: WorkBookmarkPatch): Promise<WorkBookmarkResult | null>;
  addWorkTag(id: string, tag: NormalizedTag): Promise<WorkSourceMutationResult | null>;
  removeWorkTag(id: string, tag: NormalizedTag): Promise<WorkSourceMutationResult | null>;
  /** 作品一覧と同じ条件・並びの作品IDと、そのうちお気に入りの作品ID（ページングなし） */
  listWorkIds(query: ConditionWorkIdsQuery, ctx: EvalContext): Promise<WorkIdsResponse>;
  /** お気に入りの一括設定。値が変わった作品と、存在しない作品を返す */
  bulkPatchBookmark(ids: readonly string[], bookmarked: boolean): Promise<WorkBulkChangeResult>;
  /** 作品ごとに正本を読んで書く。付いている作品は changedIds に入れない。失敗しても残りを続ける */
  bulkAddWorkTag(ids: readonly string[], tag: NormalizedTag): Promise<WorkBulkTagResult>;
  /** bulkAddWorkTag の逆。付いていない作品は changedIds に入れない */
  bulkRemoveWorkTag(ids: readonly string[], tag: NormalizedTag): Promise<WorkBulkTagResult>;
  /** 登録解除。失敗しても残りを続け、存在しない作品は failedIds に入れる */
  bulkUnregisterWorks(ids: readonly string[]): Promise<WorkBulkUnregisterResult>;
  /** 対象の作品のうち、タグごとに付いている作品数 */
  countWorkTags(ids: readonly string[]): Promise<Record<string, number>>;
  /** 再生の記録の3つは core/playRecordRules の規則で畳む。何回・どの順で届いても結果が同じ */
  /** 続きからを記録し、畳んだあとに残った記録を返す。作品が無ければ null */
  saveResume(id: string, body: ResumeBody): Promise<PlayRecordState | null>;
  /** 最後に再生を記録し、残った値を返す。作品が無ければ null */
  touchLastPlayed(id: string, at: string): Promise<string | null>;
  /** 聴了を記録し、畳んだあとに残った記録を返す。作品が無ければ null */
  recordCompletion(id: string, at: string): Promise<PlayRecordState | null>;
  /** 再開位置・lastPlayedAt・lastCompletedAt を消し、消す前の値を返す。存在しなければ null */
  clearPlayHistory(id: string): Promise<PlayHistory | null>;
  /** 再生履歴を指定の値へ書き戻す。存在しなければ false */
  restorePlayHistory(id: string, history: PlayHistory): Promise<boolean>;
  listTags(): Promise<string[]>;
  exportLibrary(): Promise<{ data: string; dataIntegrityWarning?: DataIntegrityWarning }>;
}
