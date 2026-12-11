// 作品をまたぐプレイリスト（ADR-0053）: 保存の形と /playlists 以下の要求・応答。
import { z } from "zod";
import { storedDateTimeSchema } from "./api.ts";
import { itemRefSchema } from "./itemRef.ts";

/** 1回の要求で足せる・動かせる・外せる項目の数 */
export const PLAYLIST_ITEMS_MAX_PER_REQUEST = 5000;

export const playlistNameSchema = z.string().trim().min(1);
export const playlistIdSchema = z.uuid();
export const playlistPositionSchema = z.number().int().nonnegative();

/**
 * 一覧の1行。並びは position 1本で持ち、ピン留めの塊は表示するときに pinned が先・同じなら position の順で分ける。
 * pinned と hidden は同時に true にならない。lastAddedAt は最後に項目を足した日時で、足したことが無ければ null
 */
export const playlistSchema = z.object({
  id: z.string(),
  name: z.string(),
  position: playlistPositionSchema,
  pinned: z.boolean(),
  hidden: z.boolean(),
  createdAt: z.string(),
  lastAddedAt: z.string().nullable(),
});
export type Playlist = z.infer<typeof playlistSchema>;

/** GET /playlists。非表示のものも含め、position の昇順 */
export const playlistListSchema = z.array(playlistSchema);

export const playlistItemSchema = z.object({
  id: z.string(),
  ref: itemRefSchema,
  addedAt: z.string(),
});
export type PlaylistItem = z.infer<typeof playlistItemSchema>;

/** GET /playlists/:id。項目は並びの順 */
export const playlistDetailSchema = playlistSchema.extend({
  items: z.array(playlistItemSchema),
});
export type PlaylistDetail = z.infer<typeof playlistDetailSchema>;

const itemRefsSchema = z.array(itemRefSchema).max(PLAYLIST_ITEMS_MAX_PER_REQUEST);

const itemIdsSchema = z
  .array(z.string().min(1))
  .min(1)
  .max(PLAYLIST_ITEMS_MAX_PER_REQUEST)
  .refine((ids) => new Set(ids).size === ids.length, { message: "項目 ID が重複しています" });

/** 項目の ID。null は末尾 */
const beforeSchema = z.string().min(1).nullable();

const notPinnedAndHidden = (row: { pinned?: boolean; hidden?: boolean }) =>
  !(row.pinned === true && row.hidden === true);
const PINNED_AND_HIDDEN = { message: "非表示のものはピン留めできません" };

/**
 * POST /playlists。id・position・pinned・hidden・lastAddedAt は削除の取り消しで、DELETE の応答をそのまま送り直す。
 * id を省くと採番し、position を省くと末尾、渡すとその位置に入れて埋まっていれば後ろをずらす。
 * lastAddedAt を省くと、入れた項目があれば作った時刻、無ければ null
 */
export const playlistCreateSchema = z
  .strictObject({
    name: playlistNameSchema,
    items: itemRefsSchema.optional(),
    id: playlistIdSchema.optional(),
    position: playlistPositionSchema.optional(),
    pinned: z.boolean().optional(),
    hidden: z.boolean().optional(),
    lastAddedAt: storedDateTimeSchema.nullable().optional(),
  })
  .refine(notPinnedAndHidden, PINNED_AND_HIDDEN);
export type PlaylistCreate = z.infer<typeof playlistCreateSchema>;

/** POST /playlists の応答。skippedCount は catalog に無くて入れなかった項目の数 */
export const playlistCreateResultSchema = z.object({
  playlist: playlistDetailSchema,
  skippedCount: z.number().int().nonnegative(),
});
export type PlaylistCreateResult = z.infer<typeof playlistCreateResultSchema>;

/**
 * PATCH /playlists/:id。送った列だけを変える。position は変えない。
 * hidden: true はピン留めも外す。非表示のものへの pinned: true は断る（409）
 */
export const playlistPatchSchema = z
  .strictObject({
    name: playlistNameSchema,
    pinned: z.boolean(),
    hidden: z.boolean(),
  })
  .partial()
  .refine((patch) => Object.keys(patch).length > 0, { message: "更新する内容がありません" })
  .refine(notPinnedAndHidden, PINNED_AND_HIDDEN);
export type PlaylistPatch = z.infer<typeof playlistPatchSchema>;

/** DELETE /playlists/:id の応答。POST /playlists へ送り直せば元に戻る */
export const playlistDeletedSchema = z.object({
  id: z.string(),
  name: z.string(),
  position: playlistPositionSchema,
  pinned: z.boolean(),
  hidden: z.boolean(),
  lastAddedAt: z.string().nullable(),
  items: z.array(itemRefSchema),
});
export type PlaylistDeleted = z.infer<typeof playlistDeletedSchema>;

/** PUT /playlists/order。非表示のものも含む全件の ID を新しい position の順で並べる */
export const playlistOrderSchema = z.strictObject({
  ids: z
    .array(z.string())
    .refine((ids) => new Set(ids).size === ids.length, { message: "ID が重複しています" }),
});
export type PlaylistOrder = z.infer<typeof playlistOrderSchema>;

/** POST /playlists/:id/items。before の前（null は末尾）へ、送った順に足す */
export const playlistItemsAddSchema = z.strictObject({
  items: itemRefsSchema.min(1),
  before: beforeSchema,
});
export type PlaylistItemsAdd = z.infer<typeof playlistItemsAddSchema>;

/** 足した項目の ID（送った順。入れなかったものは除く）と、catalog に無くて入れなかった数 */
export const playlistItemsAddResultSchema = z.object({
  itemIds: z.array(z.string()),
  skippedCount: z.number().int().nonnegative(),
});
export type PlaylistItemsAddResult = z.infer<typeof playlistItemsAddResultSchema>;

/** POST /playlists/:id/items/move。itemIds を、今の並びの順を保ったまま before の前（null は末尾）へ動かす */
export const playlistItemsMoveSchema = z.strictObject({
  itemIds: itemIdsSchema,
  before: beforeSchema,
});
export type PlaylistItemsMove = z.infer<typeof playlistItemsMoveSchema>;

/** POST /playlists/:id/items/remove。無い項目 ID は飛ばす */
export const playlistItemsRemoveSchema = z.strictObject({
  itemIds: itemIdsSchema,
});
export type PlaylistItemsRemove = z.infer<typeof playlistItemsRemoveSchema>;

/**
 * 外した項目を並びの順に。before は外したあとに残った項目のうち、その項目の次にあったもの（無ければ null）。
 * 取り消しは、同じ before の項目を順に POST /playlists/:id/items へ送り直す
 */
export const playlistItemsRemoveResultSchema = z.object({
  removed: z.array(
    z.object({
      id: z.string(),
      ref: itemRefSchema,
      before: z.string().nullable(),
    }),
  ),
});
export type PlaylistItemsRemoveResult = z.infer<typeof playlistItemsRemoveResultSchema>;
