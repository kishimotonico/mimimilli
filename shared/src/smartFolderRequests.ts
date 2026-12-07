// /smart-folders 以下の要求スキーマ（ADR-0040「HTTP の契約」）。client と server が同じ型を通す。
import { z } from "zod";
import { tagFiltersQuerySchema } from "./api.ts";
import { parseGroupByKey } from "./groupFilter.ts";
import { groupSortIdSchema, MAX_RANDOM_SEED, sortIdSchema } from "./library.ts";
import { scanRecordKindSchema, workChangeKindSchema } from "./scan.ts";
import { definitionShape, smartFolderIdSchema, smartFolderPositionSchema } from "./smartFolder.ts";

/** POST /smart-folders のボディ。通常の作成・既定から追加・削除の取り消しのすべてがこの形を通る。
 *  id を省くと採番して末尾に入れ、position を渡すとその位置に入れて後ろをずらす */
export const smartFolderCreateSchema = z.strictObject({
  ...definitionShape,
  id: smartFolderIdSchema.optional(),
  position: smartFolderPositionSchema.optional(),
});
export type SmartFolderCreate = z.infer<typeof smartFolderCreateSchema>;

/** PATCH /smart-folders/:id のボディ。送った列だけを更新する */
export const smartFolderPatchSchema = z
  .strictObject(definitionShape)
  .partial()
  .refine((patch) => Object.keys(patch).length > 0, { message: "更新する内容がありません" });
export type SmartFolderPatch = z.infer<typeof smartFolderPatchSchema>;

export const smartFolderOrderSchema = z.strictObject({
  ids: z
    .array(z.string())
    .refine((ids) => new Set(ids).size === ids.length, { message: "ID が重複しています" }),
});
export type SmartFolderOrder = z.infer<typeof smartFolderOrderSchema>;

// ── 作品一覧・値一覧の要求 ────────────────────────────────────

/** 作品一覧と作品ID一覧が共有する、結果の集合と並びを決める項目 */
const worksSelectionShape = {
  q: z.string().default(""),
  tags: tagFiltersQuerySchema,
  /** グループ分けの選択中の値 */
  group: z.string().min(1).optional(),
  sort: sortIdSchema,
  seed: z.coerce.number().int().min(0).max(MAX_RANDOM_SEED).optional(),
};

export const randomNeedsSeed = {
  check: (query: { sort: string; seed?: number | undefined }) =>
    query.sort !== "random" || query.seed !== undefined,
  params: { message: "sort=random には seed が必要です", path: ["seed"] },
};

/** GET /:id/works。チップは常に AND（契約にないキーは受け付けない）。sort は必須で、random には seed が要る */
export const smartFolderWorksRequestSchema = z
  .strictObject({
    ...worksSelectionShape,
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(500).optional(),
    scanRecord: scanRecordKindSchema.optional(),
    scanChange: workChangeKindSchema.optional(),
  })
  .refine(randomNeedsSeed.check, randomNeedsSeed.params);
export type SmartFolderWorksRequest = z.infer<typeof smartFolderWorksRequestSchema>;

/** GET /:id/work-ids。作品一覧と同じ条件・並びで、ページングとスキャン記録の絞り込みを持たない */
export const smartFolderWorkIdsRequestSchema = z
  .strictObject(worksSelectionShape)
  .refine(randomNeedsSeed.check, randomNeedsSeed.params);
export type SmartFolderWorkIdsRequest = z.infer<typeof smartFolderWorkIdsRequestSchema>;

const groupByQuerySchema = z.string().transform((key, ctx) => {
  const groupBy = parseGroupByKey(key);
  if (groupBy === null) {
    ctx.addIssue({ code: "custom", message: "groupBy が不正です" });
    return z.NEVER;
  }
  return groupBy;
});

/** GET /:id/groups。そのフォルダー自身の値一覧と、任意の groupBy での候補の両方に使う */
export const smartFolderGroupsRequestSchema = z.strictObject({
  groupBy: groupByQuerySchema,
  /** 返す値の並び。サーバーは既定を補わない */
  groupSort: groupSortIdSchema,
  group: z.string().min(1).optional(),
  tags: tagFiltersQuerySchema,
  q: z.string().default(""),
});
export type SmartFolderGroupsRequest = z.infer<typeof smartFolderGroupsRequestSchema>;
