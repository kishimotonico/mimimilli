// エンドポイント横断の契約: ページングエンベロープ、部分更新、エラー形式。
import { z } from "zod";
import { dataIntegrityWarningSchema } from "./dataIntegrity.ts";
import {
  dlsiteCoverSkipReasonSchema,
  dlsiteFetchErrorKindSchema,
  metaDlsiteStateSchema,
} from "./dlsite.ts";
import { normalizedTagArraySchema } from "./tagNormalize.ts";
import { dedupeTags, resumeSchema, tagSchema, urlEntrySchema, workListItemSchema } from "./work.ts";
import { rjCodeFormatSchema } from "./dlsite.ts";
import { workspacePathSchema } from "./media.ts";

// ── 作品一覧（POST /api/library/works）───────────────

/** 作品一覧のページサイズ。limit 未指定時にサーバー側で適用するデフォルト。
 *  client の追加読み込みも同じサイズでページを要求する */
export const WORKS_DEFAULT_PAGE_SIZE = 200;

/** 検索・フィルター後・ページング前の集合に対する集計。件数は total 側で持つため含まない。
 *  durationSec は totalDurationSec が未知（null）の作品を除いた合計。 */
export const collectionStatsSchema = z.object({
  trackCount: z.number().int().nonnegative(),
  durationSec: z.number().nonnegative(),
});
export type CollectionStats = z.infer<typeof collectionStatsSchema>;

/** ページングエンベロープ。total は検索・フィルター後・ページング前の件数。
 *  サーバーは page/limit 未指定でもデフォルト（page=1, limit=WORKS_DEFAULT_PAGE_SIZE）でページングする */
export const worksPageSchema = z.object({
  items: z.array(workListItemSchema),
  total: z.number().int().nonnegative(),
  stats: collectionStatsSchema,
});
export type WorksPage = z.infer<typeof worksPageSchema>;

/** GET /api/tags */
export const tagListSchema = z.array(z.string());

// ── 行方不明の作品の一括登録解除（GET /api/works/missing-count, POST /api/works/unregister-missing）──

/** status === "missing" の作品数。一括登録解除の確認ダイアログが件数表示に使う */
export const missingWorksCountSchema = z.object({
  count: z.number().int().nonnegative(),
});
export type MissingWorksCount = z.infer<typeof missingWorksCountSchema>;

export const unregisterMissingWorksResultSchema = z.object({
  deletedCount: z.number().int().nonnegative(),
  failedCount: z.number().int().nonnegative(),
});
export type UnregisterMissingWorksResult = z.infer<typeof unregisterMissingWorksResultSchema>;

// ── 編集 snapshot（GET /api/works/:id/source）────────────────

/** 1回の readMetaSource からだけ組む。閲覧 Work の複製ではない。 */
export const workEditSnapshotSchema = z.object({
  sourceRevision: z.string().min(1),
  id: z.string().min(1),
  physicalPath: z.string().min(1),
  /** 作品自身のライブラリルートからの相対パス。サーバーがルートとセットで計算する */
  relativePath: workspacePathSchema,
  title: z.string().min(1),
  tags: normalizedTagArraySchema,
  urls: z.array(urlEntrySchema),
  coverImage: z.string().nullable(),
  dlsite: metaDlsiteStateSchema,
});
export type WorkEditSnapshot = z.infer<typeof workEditSnapshotSchema>;

export const workProjectionSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("published") }),
  z.object({
    status: z.literal("pending"),
    reason: z.enum(["source_changed", "error", "identity_conflict"]),
  }),
]);
export type WorkProjection = z.infer<typeof workProjectionSchema>;

export const workSourceMutationResultSchema = z.object({
  snapshot: workEditSnapshotSchema,
  projection: workProjectionSchema,
});
export type WorkSourceMutationResult = z.infer<typeof workSourceMutationResultSchema>;

/** カバーを適用する操作の結果。選んだカバーを適用しなかったときだけ理由が入る */
const coverSkippedShape = { coverSkipped: dlsiteCoverSkipReasonSchema.nullable() };

/** POST /api/dlsite/:id/apply のレスポンス */
export const dlsiteApplyResponseSchema = workSourceMutationResultSchema.extend(coverSkippedShape);
export type DlsiteApplyResponse = z.infer<typeof dlsiteApplyResponseSchema>;

/** POST /api/works/projection。register-preview と同じ root 相対 path。 */
export const workProjectionBodySchema = z.object({
  path: workspacePathSchema,
});
export type WorkProjectionBody = z.infer<typeof workProjectionBodySchema>;

// ── 作品正本の部分更新（PATCH /api/works/:id）────────────────

const workSourceTagsSchema = z.array(tagSchema).transform((tags) => dedupeTags(tags));

export const workSourcePatchSchema = z
  .object({
    sourceRevision: z.string().min(1),
    title: z.string().min(1).optional(),
    /** タグは契約の入口で正規形へ寄せる（ADR-0005 決定5。prefix 小文字化・trim・重複排除） */
    tags: workSourceTagsSchema.optional(),
    urls: z.array(urlEntrySchema).optional(),
  })
  .refine(
    (patch) => patch.title !== undefined || patch.tags !== undefined || patch.urls !== undefined,
  );
/** クライアントが送信するリクエストボディ（tags は正規化前の生 string[]） */
export type WorkSourcePatchInput = z.input<typeof workSourcePatchSchema>;
/** サーバーがパース後に扱う型（tags は正規化済み NormalizedTag[]） */
export type WorkSourcePatch = z.output<typeof workSourcePatchSchema>;

export const workBookmarkPatchSchema = z.object({
  bookmarked: z.boolean(),
});
export type WorkBookmarkPatch = z.infer<typeof workBookmarkPatchSchema>;

export const workBookmarkResultSchema = z.object({
  bookmarked: z.boolean(),
});
export type WorkBookmarkResult = z.infer<typeof workBookmarkResultSchema>;

// ── 作品の一括操作（POST /api/works/bulk/*、ADR-0045）────────────────

const workIdListSchema = z
  .array(z.string().min(1))
  .refine((ids) => new Set(ids).size === ids.length, { message: "ID が重複しています" });

export const workBulkIdsBodySchema = z.strictObject({ ids: workIdListSchema });
export type WorkBulkIdsBody = z.infer<typeof workBulkIdsBodySchema>;

export const workBulkBookmarkBodySchema = z.strictObject({
  ids: workIdListSchema,
  bookmarked: z.boolean(),
});
export type WorkBulkBookmarkBody = z.infer<typeof workBulkBookmarkBodySchema>;

export const workBulkTagBodySchema = z.strictObject({
  ids: workIdListSchema,
  /** 単体のタグ操作と同じ検証。サーバーでは正規形になる */
  tag: tagSchema,
});
export type WorkBulkTagBody = z.output<typeof workBulkTagBodySchema>;
export type WorkBulkTagBodyInput = z.input<typeof workBulkTagBodySchema>;

/** お気に入り・タグの一括操作の結果。changedIds は実際に値が変わった作品（元に戻すの対象）、failedIds は処理できなかった作品 */
export const workBulkChangeResultSchema = z.object({
  changedIds: z.array(z.string()),
  failedIds: z.array(z.string()),
});
export type WorkBulkChangeResult = z.infer<typeof workBulkChangeResultSchema>;

/** タグの一括操作の結果。pendingIds は source は書けたが一覧への反映が保留になった作品（changedIds にも含む） */
export const workBulkTagResultSchema = workBulkChangeResultSchema.extend({
  pendingIds: z.array(z.string()),
});
export type WorkBulkTagResult = z.infer<typeof workBulkTagResultSchema>;

export const workBulkUnregisterResultSchema = z.object({
  deletedIds: z.array(z.string()),
  failedIds: z.array(z.string()),
});
export type WorkBulkUnregisterResult = z.infer<typeof workBulkUnregisterResultSchema>;

/** 対象の作品のうち、タグごとに付いている件数。1件も付いていないタグは含まない */
export const workBulkTagCountsSchema = z.object({
  counts: z.record(z.string(), z.number().int().positive()),
});
export type WorkBulkTagCounts = z.infer<typeof workBulkTagCountsSchema>;

/** POST /api/library/work-ids。作品一覧と同じ条件・並びの作品ID（ページングなし）と、そのうちお気に入りの作品ID */
export const workIdsResponseSchema = z.object({
  ids: z.array(z.string()),
  bookmarkedIds: z.array(z.string()),
});
export type WorkIdsResponse = z.infer<typeof workIdsResponseSchema>;

// ── 作品の手動登録（POST /api/works, GET /api/works/register-preview）────

export const workRegisterPreviewQuerySchema = z.object({
  path: workspacePathSchema,
});
export type WorkRegisterPreviewQuery = z.infer<typeof workRegisterPreviewQuerySchema>;

export const workRegisterPreviewSchema = z.object({
  suggestedTitle: z.string(),
  /** 孤立メタ復元時のみメタのタグを返す。通常登録時は常に空配列 */
  tags: z.array(z.string()),
  detectedRjCode: z.string().nullable(),
  descendantWorkCount: z.number().int().nonnegative(),
  alreadyRegistered: z.boolean(),
  orphanedMeta: z.boolean(),
});
export type WorkRegisterPreview = z.infer<typeof workRegisterPreviewSchema>;

export const workCreateBodySchema = z.object({
  path: workspacePathSchema,
  title: z.string().min(1),
  /** タグは契約の入口で正規形へ寄せる（ADR-0005 決定5） */
  tags: z
    .array(tagSchema)
    .default([])
    .transform((tags) => dedupeTags(tags)),
  /** 空文字はRJコードなし */
  rjCode: z.union([z.literal(""), rjCodeFormatSchema]),
  applyCover: z.boolean(),
  applyUrl: z.boolean(),
});
/** クライアントが送信するリクエストボディ（tags は正規化前の生 string[]） */
export type WorkCreateBodyInput = z.input<typeof workCreateBodySchema>;
/** サーバーがパース後に扱う型（tags は正規化済み NormalizedTag[]） */
export type WorkCreateBody = z.output<typeof workCreateBodySchema>;

export const dlsiteFetchByCodeBodySchema = z.object({
  rjCode: rjCodeFormatSchema,
});
export type DlsiteFetchByCodeBody = z.infer<typeof dlsiteFetchByCodeBodySchema>;

/** POST /api/works のレスポンス */
export const workCreateResponseSchema = workSourceMutationResultSchema.extend(coverSkippedShape);
export type WorkCreateResponse = z.infer<typeof workCreateResponseSchema>;

export const identityConflictReassignBodySchema = z.object({
  path: workspacePathSchema,
});
export type IdentityConflictReassignBody = z.infer<typeof identityConflictReassignBodySchema>;
export const identityConflictReassignResponseSchema = workSourceMutationResultSchema;
export type IdentityConflictReassignResponse = z.infer<
  typeof identityConflictReassignResponseSchema
>;

/** 保存する日時。toISOString の形にそろえるので、文字列の順が時刻の順になる */
export const storedDateTimeSchema = z.iso
  .datetime()
  .transform((value) => new Date(value).toISOString());

/** 記録の時刻が server の今より先へ進んでいてよい幅 */
export const RECORDED_AT_MAX_AHEAD_MS = 5 * 60_000;

/** 再生の記録（続きから・聴了・最後に再生）が起きた時刻。client の時計で付ける。server はこの時刻で新旧を決めるので、何回・どの順で届いても結果が同じになる */
export const recordedAtSchema = storedDateTimeSchema.refine(
  (at) => Date.parse(at) <= Date.now() + RECORDED_AT_MAX_AHEAD_MS,
  "記録の時刻が先へ進みすぎています",
);

/** POST /api/works/:id/resume（高頻度更新のため PATCH と分離） */
export const resumeBodySchema = resumeSchema.extend({ at: recordedAtSchema });
export type ResumeBody = z.infer<typeof resumeBodySchema>;

/** POST /api/works/:id/completion と /last-played の本文 */
export const playRecordBodySchema = z.object({ at: recordedAtSchema });
export type PlayRecordBody = z.infer<typeof playRecordBodySchema>;

/** 作品の再生履歴（再開位置・最後に再生した日時・最後に聴き終えた日時）。DELETE /api/works/:id/play-history が消す前の値を返し、PUT で書き戻す */
export const playHistorySchema = z.object({
  resume: resumeSchema.nullable(),
  lastPlayedAt: storedDateTimeSchema.nullable(),
  lastCompletedAt: storedDateTimeSchema.nullable(),
});
export type PlayHistory = z.infer<typeof playHistorySchema>;

/** server に残った続きからと、それを決めた出来事の時刻 */
export const resumeStateSchema = z.object({
  resume: resumeSchema.nullable(),
  resumeRecordedAt: z.iso.datetime().nullable(),
});
export type ResumeState = z.infer<typeof resumeStateSchema>;

/** POST /api/works/:id/resume の応答。届いた書き込みを畳んだあとに残った続きから */
export const resumeResponseSchema = resumeStateSchema;

/** POST /api/works/:id/completion の応答。届いた聴了のうち最も新しい日時と、畳んだあとに残った続きから */
export const completionResponseSchema = resumeStateSchema.extend({
  lastCompletedAt: z.iso.datetime(),
});
export type CompletionResponse = z.infer<typeof completionResponseSchema>;

/** POST /api/works/:id/last-played の応答。届いた最後に再生のうち最も新しい日時 */
export const lastPlayedResponseSchema = z.object({ lastPlayedAt: z.iso.datetime() });

// ── カバー画像サムネイル（GET /api/media/cover/:id?w=）───────
// キャッシュを有界にするため、許可する幅は離散値のみ。未対応の幅はリクエストされても
// normalizeThumbnailWidth() が最近傍の許可幅へ丸める（同距離は小さい方。
// selectNearestThumbnailWidth は同距離で大きい方。挙動はテストで担保する）。

export const THUMBNAIL_WIDTHS = [128, 256, 512] as const;
export type ThumbnailWidth = (typeof THUMBNAIL_WIDTHS)[number];

export function normalizeThumbnailWidth(width: number): ThumbnailWidth {
  return THUMBNAIL_WIDTHS.reduce((closest, candidate) =>
    Math.abs(candidate - width) < Math.abs(closest - width) ? candidate : closest,
  );
}

export function selectCeilThumbnailWidth(target: number): ThumbnailWidth {
  const fallback = THUMBNAIL_WIDTHS[THUMBNAIL_WIDTHS.length - 1];
  if (fallback === undefined) throw new Error("THUMBNAIL_WIDTHS must not be empty");
  return THUMBNAIL_WIDTHS.find((width) => width >= target) ?? fallback;
}

export function selectNearestThumbnailWidth(target: number): ThumbnailWidth {
  return [...THUMBNAIL_WIDTHS].reduce((nearest, width) =>
    Math.abs(width - target) <= Math.abs(nearest - target) ? width : nearest,
  );
}

export const coverQuerySchema = z.object({
  w: z.coerce.number().int().positive().optional(),
  v: z.string().min(1).optional(),
});
export type CoverQuery = z.infer<typeof coverQuerySchema>;

// ── エクスポート（POST /api/export）──────────────────────────

export const exportResponseSchema = z.object({
  /** ライブラリ全体の JSON 文字列 */
  data: z.string(),
  dataIntegrityWarning: dataIntegrityWarningSchema.optional(),
});
export type ExportResponse = z.infer<typeof exportResponseSchema>;

// ── エラー形式 ───────────────────────────────────────────────
// 4xx/5xx は常にこの形で返す。ステータスコードと code の対応:
//   404 not_found / 400 invalid_request / 403 forbidden / 415 unsupported_media_type / 409 conflict|source_changed|dlsite_refetch_required|reload_unresolved|root_reconfiguring|busy（別の操作が使用中の一時的な競合。少し待ってやり直せば通る）
//   / 502 parse_error|error / 503 offline / 500 internal
// 本文サイズ超過の 413 は Bun が本文なしで返すため、この形式にならない

export const apiErrorSchema = z.object({
  error: z.object({
    code: z.enum([
      ...dlsiteFetchErrorKindSchema.options,
      "invalid_request",
      "forbidden",
      "unsupported_media_type",
      "conflict",
      "source_changed",
      "dlsite_refetch_required",
      "reload_unresolved",
      "root_reconfiguring",
      "busy",
      "internal",
    ]),
    message: z.string(),
  }),
});
export type ApiError = z.infer<typeof apiErrorSchema>;
