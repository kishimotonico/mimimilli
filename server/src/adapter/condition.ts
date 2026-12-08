// 条件の木をアダプタへ渡す入力の型（ADR-0040）。
import type { Condition, GroupBy, GroupSortId, SortId } from "@mimimilli/shared";

/**
 * 評価コンテキスト。route が1リクエストにつき1回作る。
 * now はエポックミリ秒、timeZone は日の区切り（サーバーのタイムゾーンの IANA 名）
 */
export interface EvalContext {
  now: number;
  timeZone: string;
}

export interface ConditionWorksQuery {
  condition: Condition;
  /** スキャン記録の絞り込み。保存されない一時的な集合 */
  ids?: string[];
  sort: SortId;
  /** sort=random のとき必須。サーバーは発行しない */
  seed?: number;
  page: number;
  limit: number;
}

export interface ConditionGroupQuery {
  condition: Condition;
  groupBy: GroupBy;
  /** 返す値の並び。同順位は読み・値の UTF-8 バイト順（降順の並びは両方を逆順） */
  groupSort: GroupSortId;
}

/** 作品一覧と同じ条件・並びで、ページングなしに作品IDだけを求める入力 */
export type ConditionWorkIdsQuery = Omit<ConditionWorksQuery, "page" | "limit">;
