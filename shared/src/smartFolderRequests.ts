// /smart-folders 以下の定義の作成・更新・並べ替えの要求スキーマ（ADR-0040「HTTP の契約」）。client と server が同じ型を通す。
import { z } from "zod";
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
