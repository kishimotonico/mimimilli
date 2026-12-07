// スマートフォルダーの作品一覧・値一覧の評価呼び出し（ADR-0040）。
// 基準時刻 now をここで1リクエストにつき1回作ってアダプタへ渡す。検索規則は持たず、
// 木の組み立ては shared の buildEffectiveCondition に任せる。
import {
  buildEffectiveCondition,
  normalizeGroupValue,
  smartFolderGroupsRequestSchema,
  smartFolderWorkIdsRequestSchema,
  smartFolderWorksRequestSchema,
  WORKS_DEFAULT_PAGE_SIZE,
  type GroupValueItem,
  type Condition,
  type GroupBy,
  type SmartFolderGroupsRequest,
  type SmartFolderWorkIdsRequest,
  type SmartFolderWorksRequest,
  type WorkIdsResponse,
  type WorksPage,
} from "@mimimilli/shared";
import type { EvalContext } from "../adapter/condition.ts";
import type { DataAdapter } from "../adapter/index.ts";
import { invalidRequest } from "../lib/httpError.ts";

export interface QueriedSmartFolder {
  name: string;
  condition: Condition;
  groupBy: GroupBy | null;
}

/** グループの値を、グループ分けの種類に合わせて検証・正規化する。不正なら 400 */
function selectedGroup(
  folder: QueriedSmartFolder,
  value: string | undefined,
): { by: GroupBy; value: string } | undefined {
  if (value === undefined) return undefined;
  const by = folder.groupBy;
  if (by === null) invalidRequest(`「${folder.name}」にはグループ分けがありません`);
  const normalized = normalizeGroupValue(by, value);
  if (normalized === null) {
    invalidRequest(
      by.kind === "addedYear"
        ? "追加年は 1970〜9998 の年で指定してください"
        : `「${folder.name}」のグループの指定が不正です`,
    );
  }
  return { by, value: normalized };
}

/** sort=random で seed が無い、契約にないキーを送るなど、契約に合わない要求は 400 */
export function parseSmartFolderWorksRequest(raw: unknown): SmartFolderWorksRequest {
  const parsed = smartFolderWorksRequestSchema.safeParse(raw);
  if (!parsed.success) {
    invalidRequest(parsed.error.issues[0]?.message ?? "作品一覧の要求が不正です");
  }
  return parsed.data;
}

export function parseSmartFolderGroupsRequest(raw: unknown): SmartFolderGroupsRequest {
  const parsed = smartFolderGroupsRequestSchema.safeParse(raw);
  if (!parsed.success) {
    invalidRequest(parsed.error.issues[0]?.message ?? "グループ分けの要求が不正です");
  }
  return parsed.data;
}

/** 評価の文脈。基準時刻はリクエストごとに1回作る */
export function createEvalContext(timeZone: string): EvalContext {
  return { now: Date.now(), timeZone };
}

export async function queryFolderWorks(
  adapter: DataAdapter,
  timeZone: string,
  folder: QueriedSmartFolder,
  request: SmartFolderWorksRequest,
  ids?: string[],
): Promise<WorksPage> {
  return adapter.queryWorks(
    {
      condition: buildEffectiveCondition({
        condition: folder.condition,
        group: selectedGroup(folder, request.group),
        tags: request.tags,
        q: request.q,
      }),
      ...(ids ? { ids } : {}),
      sort: request.sort,
      seed: request.seed,
      page: request.page ?? 1,
      limit: request.limit ?? WORKS_DEFAULT_PAGE_SIZE,
    },
    createEvalContext(timeZone),
  );
}

export function parseSmartFolderWorkIdsRequest(raw: unknown): SmartFolderWorkIdsRequest {
  const parsed = smartFolderWorkIdsRequestSchema.safeParse(raw);
  if (!parsed.success) {
    invalidRequest(parsed.error.issues[0]?.message ?? "作品IDの一覧の要求が不正です");
  }
  return parsed.data;
}

/** 作品一覧（queryFolderWorks）と同じ条件・並びで、作品IDだけを返す */
export async function queryFolderWorkIds(
  adapter: DataAdapter,
  timeZone: string,
  folder: QueriedSmartFolder,
  request: SmartFolderWorkIdsRequest,
): Promise<WorkIdsResponse> {
  return adapter.listWorkIds(
    {
      condition: buildEffectiveCondition({
        condition: folder.condition,
        group: selectedGroup(folder, request.group),
        tags: request.tags,
        q: request.q,
      }),
      sort: request.sort,
      seed: request.seed,
    },
    createEvalContext(timeZone),
  );
}

export async function queryFolderGroups(
  adapter: DataAdapter,
  timeZone: string,
  folder: QueriedSmartFolder,
  request: SmartFolderGroupsRequest,
): Promise<GroupValueItem[]> {
  return adapter.groupWorks(
    {
      condition: buildEffectiveCondition({
        condition: folder.condition,
        group: selectedGroup(folder, request.group),
        tags: request.tags,
        q: request.q,
      }),
      groupBy: request.groupBy,
      groupSort: request.groupSort,
    },
    createEvalContext(timeZone),
  );
}
