// 作品をまたぐプレイリスト（ADR-0053）: 保存の形と /playlists 以下の要求・応答。
import { z } from "zod";
import { storedDateTimeSchema } from "./api.ts";
import { itemRefSchema } from "./itemRef.ts";

/** 1回の要求で新しく足せる項目の数。戻す・動かす・外すには上限を置かない */
export const PLAYLIST_ITEMS_MAX_PER_REQUEST = 5000;

export const playlistNameSchema = z.string().trim().min(1);
export const playlistIdSchema = z.uuid();
export const playlistItemIdSchema = z.uuid();
export const playlistPositionSchema = z.number().int().nonnegative();

/**
 * 一覧の1行。並びは position 1本で持ち、ピン留めの塊は表示するときに pinned が先・同じなら position の順で分ける。
 * pinned と hidden は同時に true にならない。lastAddedAt は最後に項目を足した日時で、足したことが無ければ null
 */
export const playlistSchema = z.object({
  id: playlistIdSchema,
  name: z.string(),
  position: playlistPositionSchema,
  pinned: z.boolean(),
  hidden: z.boolean(),
  createdAt: storedDateTimeSchema,
  lastAddedAt: storedDateTimeSchema.nullable(),
});
export type Playlist = z.infer<typeof playlistSchema>;

/** GET /playlists。非表示のものも含め、position の昇順 */
export const playlistListSchema = z.array(playlistSchema);

export const playlistItemSchema = z.object({
  id: playlistItemIdSchema,
  ref: itemRefSchema,
  addedAt: storedDateTimeSchema,
});
export type PlaylistItem = z.infer<typeof playlistItemSchema>;

/** GET /playlists/:id の項目の状態。たどれないものは理由を1つの値で返し、灰色の行にする */
export const playlistItemStateSchema = z.enum([
  "ok",
  /** 作品のファイルが見つかりません */
  "work_missing",
  /** 作品のメタデータを読み込めません */
  "work_error",
  /** 作品にそのトラックがありません */
  "track_missing",
  /** 作品の既定の構成にトラックがありません（作品まるごとの項目） */
  "no_tracks",
  /** catalog に作品がありません（不明な作品）。保存値が読めない作品もここへ寄せる */
  "unknown_work",
]);
export type PlaylistItemState = z.infer<typeof playlistItemStateSchema>;

/**
 * GET /playlists/:id の項目。表示と再生に要る事実を読むときに catalog から引く。
 * - work: 作品の題・サークル・カバーの版。unknown_work のときだけ null
 * - 作品まるごとの項目: trackCount と durationSec は既定の構成のもの（長さは全トラックが分かるときだけ。分からなければ null）。track は null
 * - トラックの項目: track にトラックの題と構成の中の番号（そのトラックが見つからなければ null）。durationSec はそのトラックの長さ。trackCount は null
 */
export const playlistItemViewSchema = z.object({
  id: playlistItemIdSchema,
  ref: itemRefSchema,
  addedAt: storedDateTimeSchema,
  state: playlistItemStateSchema,
  work: z
    .object({
      title: z.string(),
      circleName: z.string().nullable(),
      coverVersion: z.string().nullable(),
    })
    .nullable(),
  trackCount: z.number().int().nonnegative().nullable(),
  durationSec: z.number().finite().positive().nullable(),
  track: z.object({ title: z.string(), number: z.number().int().positive() }).nullable(),
});
export type PlaylistItemView = z.infer<typeof playlistItemViewSchema>;

/** GET /playlists/:id。項目は並びの順 */
export const playlistContentsSchema = playlistSchema.extend({
  items: z.array(playlistItemViewSchema),
});
export type PlaylistContents = z.infer<typeof playlistContentsSchema>;

/** 保存している行と項目の参照。作る・戻すの応答 */
export const playlistDetailSchema = playlistSchema.extend({
  items: z.array(playlistItemSchema),
});
export type PlaylistDetail = z.infer<typeof playlistDetailSchema>;

const newItemRefsSchema = z.array(itemRefSchema).max(PLAYLIST_ITEMS_MAX_PER_REQUEST);

const uniqueIds = <T>(ids: T[], idOf: (value: T) => string) =>
  new Set(ids.map(idOf)).size === ids.length;
const DUPLICATED_ITEM_IDS = { message: "項目 ID が重複しています" };

const itemIdsSchema = z
  .array(z.string().min(1))
  .min(1)
  .refine((ids) => uniqueIds(ids, (id) => id), DUPLICATED_ITEM_IDS);

/** 項目の ID。null は末尾 */
const beforeSchema = z.string().min(1).nullable();

const PINNED_AND_HIDDEN = "非表示のものはピン留めできません";

/** POST /playlists。items は catalog で確かめ、無いものを弾く。入った項目があれば lastAddedAt は作った時刻 */
export const playlistCreateSchema = z.strictObject({
  name: playlistNameSchema,
  items: newItemRefsSchema.optional(),
});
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
  .refine((patch) => !(patch.pinned === true && patch.hidden === true), PINNED_AND_HIDDEN);
export type PlaylistPatch = z.infer<typeof playlistPatchSchema>;

/**
 * DELETE /playlists/:id の応答で、POST /playlists/restore の本文。消したときの行と項目をそのまま持つ。
 * 戻すときは catalog で確かめず、日時も項目 ID も元のまま。position が埋まっていればその位置以降を後ろへ送る
 */
export const playlistSnapshotSchema = z
  .strictObject({
    id: playlistIdSchema,
    name: playlistNameSchema,
    position: playlistPositionSchema,
    pinned: z.boolean(),
    hidden: z.boolean(),
    createdAt: storedDateTimeSchema,
    lastAddedAt: storedDateTimeSchema.nullable(),
    items: z
      .array(
        z.strictObject({
          id: playlistItemIdSchema,
          ref: itemRefSchema,
          addedAt: storedDateTimeSchema,
        }),
      )
      .refine((items) => uniqueIds(items, (item) => item.id), DUPLICATED_ITEM_IDS),
  })
  .refine((row) => !(row.pinned && row.hidden), PINNED_AND_HIDDEN);
export type PlaylistSnapshot = z.infer<typeof playlistSnapshotSchema>;

/** PUT /playlists/order。非表示のものも含む全件の ID を新しい position の順で並べる */
export const playlistOrderSchema = z.strictObject({
  ids: z
    .array(z.string())
    .refine((ids) => uniqueIds(ids, (id) => id), { message: "ID が重複しています" }),
});
export type PlaylistOrder = z.infer<typeof playlistOrderSchema>;

/** POST /playlists/:id/items。before の前（null は末尾）へ、送った順に足す。catalog に無いものは弾く */
export const playlistItemsAddSchema = z.strictObject({
  items: newItemRefsSchema.min(1),
  before: beforeSchema,
});
export type PlaylistItemsAdd = z.infer<typeof playlistItemsAddSchema>;

/** 足した項目の ID（送った順。入れなかったものは除く）と、catalog に無くて入れなかった数 */
export const playlistItemsAddResultSchema = z.object({
  itemIds: z.array(playlistItemIdSchema),
  skippedCount: z.number().int().nonnegative(),
});
export type PlaylistItemsAddResult = z.infer<typeof playlistItemsAddResultSchema>;

/**
 * POST /playlists/:id/items/move。itemIds を、今の並びの順を保ったまま before の前（null は末尾）へ動かす。
 * 無い項目 ID は飛ばす
 */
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

/** 外した項目。before は、外したあとに残った項目のうち、その項目の次にあったもの（無ければ null） */
export const removedPlaylistItemSchema = z.strictObject({
  id: playlistItemIdSchema,
  ref: itemRefSchema,
  addedAt: storedDateTimeSchema,
  before: z.string().min(1).nullable(),
});
export type RemovedPlaylistItem = z.infer<typeof removedPlaylistItemSchema>;

/** POST /playlists/:id/items/remove の応答。外した項目を並びの順に。removed をそのまま items/restore へ送れば戻る */
export const playlistItemsRemoveResultSchema = z.object({
  removed: z.array(removedPlaylistItemSchema),
});
export type PlaylistItemsRemoveResult = z.infer<typeof playlistItemsRemoveResultSchema>;

/**
 * POST /playlists/:id/items/restore。外した項目を、項目 ID・日時を保って1回で戻す。catalog で確かめず、lastAddedAt も進めない。
 * before の前（null か、もう無い項目なら末尾）へ入れ、同じ置き場所の項目は送った順に並ぶ。項目 ID が既にあれば 409
 */
export const playlistItemsRestoreSchema = z.strictObject({
  removed: z
    .array(removedPlaylistItemSchema)
    .min(1)
    .refine((items) => uniqueIds(items, (item) => item.id), DUPLICATED_ITEM_IDS),
});
export type PlaylistItemsRestore = z.infer<typeof playlistItemsRestoreSchema>;

/** POST /playlists/containing。作品（workIds、または missing の全作品）を指す項目（作品まるごと・トラックとも）を1件でも持つプレイリストの数を引く。登録解除の確認用 */
export const playlistContainingSchema = z.union([
  z.strictObject({ workIds: z.array(z.string().min(1)).min(1) }),
  /** 行方不明（missing）の作品すべて。まとめての登録解除の確認用 */
  z.strictObject({ missing: z.literal(true) }),
]);
export type PlaylistContaining = z.infer<typeof playlistContainingSchema>;

export const playlistContainingResultSchema = z.object({
  playlistCount: z.number().int().nonnegative(),
});
export type PlaylistContainingResult = z.infer<typeof playlistContainingResultSchema>;
