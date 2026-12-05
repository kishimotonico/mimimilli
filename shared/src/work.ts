// work ドメインのスキーマ。client/src/entities/work/model.ts の型を契約として固定したもの。
import { z } from "zod";
import { coverKindSchema, coverSchema } from "./cover.ts";
import { dlsiteStateSchema } from "./dlsite.ts";
import type { DlsiteState } from "./dlsite.ts";
import { toSlashPathWithoutTrailingSlash, workspacePath, workspacePathSchema } from "./media.ts";
import type { WorkspacePath } from "./media.ts";
import { trackDurationKindSchema } from "./duration.ts";
import {
  isInvalidTrackStart,
  resolveTrackDuration,
  trackDurationSecOrNull,
  type ProbeDurationResult,
} from "./duration.ts";
import { compareUtf8Bytes } from "./text.ts";
import { normalizedTagArraySchema, type NormalizedTag } from "./tagNormalize.ts";

export type { NormalizedTag } from "./tagNormalize.ts";
export {
  dedupeTags,
  normalizeTag,
  normalizedTagArraySchema,
  normalizedTagInputArraySchema,
  normalizeTags,
  RESERVED_TAG_PREFIX,
  tagSchema,
  TagNormalizationError,
} from "./tagNormalize.ts";

/** http/https の絶対 URL のみ許可する（外部リンク href 用）。 */
export function isHttpAbsoluteUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

/** 安全に href に出せる外部 URL。許可スキーム以外は null。 */
export function toSafeExternalUrlHref(url: string): string | null {
  return isHttpAbsoluteUrl(url) ? url : null;
}

const httpAbsoluteUrlSchema = z.string().refine(isHttpAbsoluteUrl, {
  message: "URL must be an absolute http or https URL",
});

export const urlEntrySchema = z.object({
  label: z.string(),
  url: httpAbsoluteUrlSchema,
});
export type UrlEntry = z.infer<typeof urlEntrySchema>;

/** トラック = 「指定ファイルの指定区間を再生する」。start/end 省略時はファイル全体 */
const uuidV4Schema = z.uuid({ version: "v4" });

/** start/endはファイル内の絶対時刻（秒）。トラックの正本表現で、mimimilli.json にもこの形で保存する */
const trackBaseSchema = z.object({
  id: uuidV4Schema,
  title: z.string(),
  file: z.string(),
  start: z.number().nonnegative().optional(),
  end: z.number().nonnegative().optional(),
});

function refineTrackEndAfterStart(
  track: { start?: number; end?: number },
  ctx: z.RefinementCtx,
): void {
  if (track.end !== undefined && track.end <= (track.start ?? 0)) {
    ctx.addIssue({
      code: "custom",
      path: ["end"],
      message: "endはstartより大きい値である必要があります",
    });
  }
}

export const trackSchema = trackBaseSchema.superRefine(refineTrackEndAfterStart);
export type Track = z.infer<typeof trackSchema>;

export const playlistSchema = z.object({
  id: uuidV4Schema,
  name: z.string().min(1),
  tracks: z.array(trackSchema),
});
export type Playlist = z.infer<typeof playlistSchema>;

/** デフォルトプレイリストの純粋な選択。ID 不一致時は null（エラー変換は呼び出し側）。 */
export function selectDefaultPlaylist<P extends { id: string }>(
  playlists: readonly P[],
  defaultPlaylistId: string | null | undefined,
): P | null {
  if (playlists.length === 0) return null;
  if (defaultPlaylistId) {
    return playlists.find((playlist) => playlist.id === defaultPlaylistId) ?? null;
  }
  return playlists[0]!;
}

/**
 * API DTO 用の解決済みトラック。durationSec はトラック区間の相対長（秒）で、
 * end 省略時はファイル全体長から解決する。durationKind が resolved 以外のときは
 * durationSec は null（0 で埋めない）。UI は durationKind で未計測と計測失敗を区別する。
 */
export const resolvedTrackSchema = trackBaseSchema
  .extend({
    durationSec: z.number().finite().positive().nullable(),
    durationKind: trackDurationKindSchema,
  })
  .superRefine((track, ctx) => {
    refineTrackEndAfterStart(track, ctx);
    if (track.durationKind === "resolved") {
      if (track.durationSec === null) {
        ctx.addIssue({
          code: "custom",
          path: ["durationSec"],
          message: "durationKind が resolved のとき durationSec は必須です",
        });
      }
    } else if (track.durationSec !== null) {
      ctx.addIssue({
        code: "custom",
        path: ["durationSec"],
        message: "durationKind が resolved 以外のとき durationSec は null である必要があります",
      });
    }
  });
export type ResolvedTrack = z.infer<typeof resolvedTrackSchema>;

export const resolvedPlaylistSchema = z.object({
  id: uuidV4Schema,
  name: z.string().min(1),
  tracks: z.array(resolvedTrackSchema),
});
export type ResolvedPlaylist = z.infer<typeof resolvedPlaylistSchema>;

/**
 * トラックの解決済み再生時間（秒）を求める共通式。start/end は絶対ファイル時刻、
 * 戻り値は相対長。probe はファイル全体長のプローブ結果。
 * 解決不能の場合は null（0/負の値をDTOへ流さない）。
 * 不正 start の判定は isInvalidTrackStart に集約する。
 */
export function resolveTrackDurationSec(
  track: Pick<Track, "start" | "end">,
  probe: ProbeDurationResult,
): number | null {
  return trackDurationSecOrNull(resolveTrackDuration(track, probe));
}

export { isInvalidTrackStart, resolveTrackDuration };

/** 作品の再開位置。offsetSec はトラック区間先頭からの相対秒。 */
export const resumeSchema = z.object({
  playlistId: uuidV4Schema,
  trackId: uuidV4Schema,
  offsetSec: z.number().nonnegative(),
});
export type Resume = z.infer<typeof resumeSchema>;

export const workStatusSchema = z.enum(["ok", "missing", "error"]);
export type WorkStatus = z.infer<typeof workStatusSchema>;

export type { Cover } from "./cover.ts";

/** 作品の配置形式。folder は作品フォルダー、audio-file は音声ファイル単体（WorkPlacement.kind と同じ値） */
export const workPlacementKindSchema = z.enum(["folder", "audio-file"]);
export type WorkPlacementKind = z.infer<typeof workPlacementKindSchema>;

export const workSummarySchema = z.object({
  id: z.string(),
  title: z.string(),
  cover: coverSchema,
  status: workStatusSchema,
  placementKind: workPlacementKindSchema,
  physicalPath: z.string(),
  /** デフォルトプレイリストの合計再生時間（秒）。未解決トラックを1件でも含む場合はnull（未知）。 */
  totalDurationSec: z.number().nullable(),
  addedAt: z.string(),
  errorMessage: z.string().nullable(),
  urls: z.array(urlEntrySchema),
  tags: normalizedTagArraySchema,
  trackCount: z.number().int().nonnegative(),
  bookmarked: z.boolean(),
  lastPlayedAt: z.string().nullable(),
  dlsite: dlsiteStateSchema,
});
export type WorkSummary = z.infer<typeof workSummarySchema>;

/** 一覧の外部連携表示に要る最小限のDLsite状態（rjCode有無とstatusのみ）。 */
export const workListItemDlsiteSchema = dlsiteStateSchema.pick({
  rjCode: true,
  status: true,
});
export type WorkListItemDlsite = z.infer<typeof workListItemDlsiteSchema>;

/** 一覧表示専用の軽量な作品DTO。検索・詳細編集で必要な情報は含めない。 */
export const workListItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  cover: coverSchema,
  status: workStatusSchema,
  placementKind: workPlacementKindSchema,
  totalDurationSec: z.number().nullable(),
  trackCount: z.number().int().nonnegative(),
  bookmarked: z.boolean(),
  lastPlayedAt: z.string().nullable(),
  circleName: z.string().nullable(),
  /** 作品フォルダー自身のライブラリルートからの相対パス（ScanCandidate.pathと同じ形）。
   *  フォルダー列にはこの親ディレクトリ部分をUI側で取り出して表示する。フルパスは持たせない。 */
  relativePath: workspacePathSchema,
  dlsite: workListItemDlsiteSchema,
});
export type WorkListItem = z.infer<typeof workListItemSchema>;

/** DlsiteState を一覧表示用の最小限の形へ投影する。 */
export function toWorkListItemDlsite(dlsite: DlsiteState): WorkListItemDlsite {
  return { rjCode: dlsite.rjCode, status: dlsite.status };
}

/** 絶対パス physicalPath をライブラリルート root からの相対パスへ変換する。root 外と相対パスは throw する。 */
export function relativeToRoot(physicalPath: string, root: string): WorkspacePath {
  const relative = relativeWithinRoot(physicalPath, root);
  if (relative === null) {
    throw new Error(
      `ライブラリルート配下の絶対パスではありません: ${physicalPath}（root: ${root}）`,
    );
  }
  return relative;
}

/** relativeToRoot と同じ変換で、root 外と相対パスを throw せず null にする */
export function relativeWithinRoot(physicalPath: string, root: string): WorkspacePath | null {
  if (!isWithinRoot(physicalPath, root)) return null;
  const normalizedPath = toSlashPathWithoutTrailingSlash(physicalPath);
  const normalizedRoot = toSlashPathWithoutTrailingSlash(root);
  return workspacePath(normalizedPath.slice(normalizedRoot.length).replace(/^\/+/, ""));
}

/**
 * 絶対パス path が root 自身か配下かを、正規化済みの文字列で判定する（API・DB・fixture の文字列用）。
 * 区切りは "/" に揃え、境界は区切りで見る。ドライブ文字つきの root は大文字小文字を区別しない。
 * 実ファイルシステムのパスで .. や大文字小文字の解決が要るときは server の isPathWithin を使う。
 */
export function isWithinRoot(path: string, root: string): boolean {
  if (!/^(?:[\\/]|[A-Za-z]:)/.test(path)) return false;
  const normalizedRoot = toSlashPathWithoutTrailingSlash(root);
  const fold = /^[A-Za-z]:/.test(normalizedRoot)
    ? (value: string) => value.toLowerCase()
    : (value: string) => value;
  const comparedPath = fold(toSlashPathWithoutTrailingSlash(path));
  const comparedRoot = fold(normalizedRoot);
  return comparedPath === comparedRoot || comparedPath.startsWith(`${comparedRoot}/`);
}

const CIRCLE_TAG_PREFIXES = ["サークル/", "circle/"];

/**
 * タグ群から代表サークル名を選ぶ。
 * サークルタグが複数ある場合は compareUtf8Bytes 昇順で先頭を採用する（正の挙動）。
 * サークルタグが無ければ null。
 */
export function extractCircleName(tags: string[]): string | null {
  const circleTag = tags
    .filter((tag) => CIRCLE_TAG_PREFIXES.some((prefix) => tag.startsWith(prefix)))
    .sort(compareUtf8Bytes)[0];
  return circleTag ? circleTag.slice(circleTag.indexOf("/") + 1) : null;
}

/** WorkSummary を一覧用の公開契約へ投影する。relativePath は作品のライブラリルートからの相対パス。 */
export function toWorkListItem(work: WorkSummary, relativePath: WorkspacePath): WorkListItem {
  return {
    id: work.id,
    title: work.title,
    cover: work.cover,
    status: work.status,
    placementKind: work.placementKind,
    totalDurationSec: work.totalDurationSec,
    trackCount: work.trackCount,
    bookmarked: work.bookmarked,
    lastPlayedAt: work.lastPlayedAt,
    circleName: extractCircleName(work.tags),
    relativePath,
    dlsite: toWorkListItemDlsite(work.dlsite),
  };
}

export function refinePlaylistCollection(
  playlists: Array<Pick<Playlist, "id"> & { tracks: Array<Pick<Track, "id">> }>,
  defaultPlaylistId: string | null,
  ctx: z.RefinementCtx,
): void {
  const playlistIds = new Set<string>();
  const trackIds = new Set<string>();
  for (let playlistIndex = 0; playlistIndex < playlists.length; playlistIndex++) {
    const playlist = playlists[playlistIndex]!;
    if (playlistIds.has(playlist.id)) {
      ctx.addIssue({
        code: "custom",
        path: ["playlists", playlistIndex, "id"],
        message: `プレイリストIDが重複しています: ${playlist.id}`,
      });
    }
    playlistIds.add(playlist.id);
    for (let trackIndex = 0; trackIndex < playlist.tracks.length; trackIndex++) {
      const track = playlist.tracks[trackIndex]!;
      if (trackIds.has(track.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["playlists", playlistIndex, "tracks", trackIndex, "id"],
          message: `トラックIDが重複しています: ${track.id}`,
        });
      }
      trackIds.add(track.id);
    }
  }
  if (defaultPlaylistId !== null && !playlistIds.has(defaultPlaylistId)) {
    ctx.addIssue({
      code: "custom",
      path: ["defaultPlaylistId"],
      message: `指定されたプレイリストIDが存在しません: ${defaultPlaylistId}`,
    });
  }
}

export function refineWorkCoverFields(
  work: Pick<Work, "cover" | "coverKind" | "coverImage">,
  ctx: z.RefinementCtx,
): void {
  switch (work.coverKind) {
    case "none":
      if (work.cover !== null) {
        ctx.addIssue({
          code: "custom",
          path: ["cover"],
          message: "coverKind が none のとき cover は null である必要があります",
        });
      }
      if (work.coverImage !== null) {
        ctx.addIssue({
          code: "custom",
          path: ["coverImage"],
          message: "coverKind が none のとき coverImage は null である必要があります",
        });
      }
      break;
    case "unmeasured":
      if (work.cover !== null) {
        ctx.addIssue({
          code: "custom",
          path: ["cover"],
          message: "coverKind が unmeasured のとき cover は null である必要があります",
        });
      }
      if (work.coverImage === null) {
        ctx.addIssue({
          code: "custom",
          path: ["coverImage"],
          message: "coverKind が unmeasured のとき coverImage は必須です",
        });
      }
      break;
    case "measured":
      if (work.cover === null) {
        ctx.addIssue({
          code: "custom",
          path: ["cover"],
          message: "coverKind が measured のとき cover は必須です",
        });
      } else if (work.coverImage !== work.cover.image) {
        ctx.addIssue({
          code: "custom",
          path: ["coverImage"],
          message:
            "coverKind が measured のとき coverImage は cover.image と一致する必要があります",
        });
      }
      break;
  }
}

export const workSchema = workSummarySchema
  .omit({ trackCount: true })
  .extend({
    /** 作品自身のライブラリルートからの相対パス（WorkListItem.relativePath と同じ形）。
     *  サーバーがルートとセットで計算する。ルートの外にある作品（旧ルートの行方不明など）は null */
    relativePath: workspacePathSchema.nullable(),
    coverKind: coverKindSchema,
    coverImage: z.string().nullable(),
    defaultPlaylistId: uuidV4Schema.nullable(),
    createdAt: z.string().nullable(),
    playlists: z.array(resolvedPlaylistSchema),
    resume: resumeSchema.nullable(),
  })
  .superRefine((work, ctx) => {
    refinePlaylistCollection(work.playlists, work.defaultPlaylistId, ctx);
    refineWorkCoverFields(work, ctx);
  });
export type Work = z.infer<typeof workSchema>;

/** カタログへ保存する作品。relativePath は読み出すときにルートとセットで導く値なので持たない */
export type WorkRecord = Omit<Work, "relativePath">;

/** 詳細作品から一覧と同じデフォルトプレイリスト基準のトラック数を求める。 */
export function getDefaultPlaylistTrackCount(
  work: Pick<Work, "playlists" | "defaultPlaylistId">,
): number {
  const playlist =
    work.playlists.find((candidate) => candidate.id === work.defaultPlaylistId) ??
    work.playlists[0];
  return playlist?.tracks.length ?? 0;
}

// ── タグ解析 ──────────────────────────────────────────────────

export interface ParsedTag {
  kind: "annotated" | "flat";
  prefix: string;
  value: string;
  raw: string;
}

/** タグ文字列（"cv/水瀬なずな", "サークル/夜想曲", "バイノーラル" など）を解析する。
 *  最初のスラッシュでのみ分割する（値にスラッシュが含まれてもよい） */
export function parseTag(tag: string): ParsedTag {
  const idx = tag.indexOf("/");
  if (idx > 0) {
    return {
      kind: "annotated",
      prefix: tag.slice(0, idx).toLowerCase(),
      value: tag.slice(idx + 1),
      raw: tag,
    };
  }
  return { kind: "flat", prefix: "", value: tag, raw: tag };
}

/** タグの同一性判定（prefix は大文字小文字を無視、値は区別）。両者とも正規化済みが前提のため
 *  単純な文字列比較でよい（normalizeTag の再実行は不要）。 */
export function tagEquals(a: NormalizedTag, b: NormalizedTag): boolean {
  return a === b;
}
