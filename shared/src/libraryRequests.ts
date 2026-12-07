// /api/library 以下の要求スキーマ（ADR-0049「API と URL」）。検索条件を本文で受ける。
// 木を作るのは queryToCondition の1か所で、route は検証済みの値を渡すだけ。
import { z } from "zod";
import { groupBySchema, normalizeGroupValue } from "./groupFilter.ts";
import { groupSortIdSchema, MAX_RANDOM_SEED, sortIdSchema } from "./library.ts";
import { libraryQuerySchema } from "./libraryQuery.ts";
import { scanRecordKindSchema, workChangeKindSchema } from "./scan.ts";

const randomNeedsSeed = {
  check: (query: { sort: string; seed?: number | undefined }) =>
    query.sort !== "random" || query.seed !== undefined,
  params: { message: "sort=random には seed が必要です", path: ["seed"] },
};

/** 選んだ値。値は groupBy に合わせて検証・正規化する */
const groupSelectionSchema = z
  .strictObject({ by: groupBySchema, value: z.string().min(1) })
  .transform((group, ctx) => {
    const value = normalizeGroupValue(group.by, group.value);
    if (value === null) {
      ctx.addIssue({ code: "custom", message: "グループの値が不正です", path: ["value"] });
      return z.NEVER;
    }
    return { by: group.by, value };
  });

const selectionShape = {
  query: libraryQuerySchema,
  group: groupSelectionSchema.optional(),
};

const worksSelectionShape = {
  ...selectionShape,
  sort: sortIdSchema,
  seed: z.number().int().min(0).max(MAX_RANDOM_SEED).optional(),
};

/** POST /library/works。limit: 0 は件数（total）だけ。sort は必須で、random には seed が要る */
export const libraryWorksRequestSchema = z
  .strictObject({
    ...worksSelectionShape,
    page: z.number().int().min(1).optional(),
    limit: z.number().int().min(0).max(500).optional(),
    scanRecord: scanRecordKindSchema.optional(),
    scanChange: workChangeKindSchema.optional(),
  })
  .refine(randomNeedsSeed.check, randomNeedsSeed.params);
export type LibraryWorksRequest = z.infer<typeof libraryWorksRequestSchema>;

/** POST /library/work-ids。作品一覧と同じ条件・並びで、ページングとスキャン記録の絞り込みを持たない */
export const libraryWorkIdsRequestSchema = z
  .strictObject(worksSelectionShape)
  .refine(randomNeedsSeed.check, randomNeedsSeed.params);
export type LibraryWorkIdsRequest = z.infer<typeof libraryWorkIdsRequestSchema>;

/** POST /library/groups。条件を満たす作品を groupBy の値ごとに集計する */
export const libraryGroupsRequestSchema = z.strictObject({
  ...selectionShape,
  groupBy: groupBySchema,
  /** 返す値の並び。サーバーは既定を補わない */
  groupSort: groupSortIdSchema,
});
export type LibraryGroupsRequest = z.infer<typeof libraryGroupsRequestSchema>;
