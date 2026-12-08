// GET /api/library/lookup の契約（ADR-0049「Ctrl+K のパレット」）。パレットがタグと作品を引く。絞り込みのモデルからは切り離している。
import { z } from "zod";
import type { NormalizedTag, TagPath } from "./tagNormalize.ts";

/** タグ・作品それぞれの上限 */
export const LIBRARY_LOOKUP_LIMIT = 5;
export const MAX_LOOKUP_QUERY_LENGTH = 100;

export const libraryLookupQuerySchema = z.strictObject({
  q: z.string().trim().min(1).max(MAX_LOOKUP_QUERY_LENGTH),
});

export const libraryLookupResponseSchema = z.object({
  /** 入力がパスか prefix のラベルに当たったときの、そのパターン（`cv/*`）。作品数は「cv/ で始まるタグすべて」の数と同じ定義 */
  under: z
    .object({
      path: z.custom<TagPath>((value) => typeof value === "string"),
      count: z.number().int().nonnegative(),
    })
    .nullable(),
  /** タグ名の部分一致。全作品での件数の多い順 */
  tags: z.array(
    z.object({
      tag: z.custom<NormalizedTag>((value) => typeof value === "string"),
      count: z.number().int().nonnegative(),
    }),
  ),
  /** RJ コードの完全一致 → タイトルの前方一致 → 部分一致の順、それぞれタイトル順 */
  works: z.array(z.object({ id: z.string(), title: z.string(), rjCode: z.string().nullable() })),
});
export type LibraryLookupResponse = z.infer<typeof libraryLookupResponseSchema>;
