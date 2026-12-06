import { join } from "node:path";
import { CoverSaveError } from "../../errors.ts";
import { isPerFileFsError } from "../../lib/fsError.ts";
import {
  commitTempFile,
  removeTempFile,
  restoreAsideFile,
  setAsideFile,
  writeTempFile,
} from "./atomicFile.ts";
import {
  dlsiteCoverBaseName,
  errorMessage,
  type DlsiteCoverSkipReason,
  type WorkPlacement,
} from "@mimimilli/shared";
import { getCategoryLogger } from "../../lib/logger.ts";
import { normalizeDlsiteCoverUrl } from "./dlsite.ts";
import type { DlsiteCache } from "./dlsiteCache.ts";
import { resolveWithin } from "./paths.ts";
import {
  COVER_EXTENSION_BY_CONTENT_TYPE,
  inspectDlsiteCover,
  sniffImageContentType,
} from "./dlsiteCoverImage.ts";
import type { CoverColumns } from "./workRowMapping.ts";

const dlsiteLogger = getCategoryLogger("dlsite");

/** カバーの保存で包むのはそのファイルだけの失敗。ディスク全体の失敗やバグはそのまま投げ、internal として扱う */
function coverSaveFailure(error: unknown): Error {
  if (isPerFileFsError(error)) return new CoverSaveError({ cause: error });
  return error instanceof Error ? error : new Error(String(error));
}

export interface StagedCover {
  fileName: string;
  dimensions: NonNullable<CoverColumns["dimensions"]>;
  /** 最終名へ確定する。旧カバーは退避され、saveWithDlsiteCover が保存の成否で消すか戻す */
  place(): void;
}

/**
 * キャッシュにあるカバーを作品の配置に沿った名前で保存する共通手順。
 * ステージ → persist 内の place() で配置 → persist 失敗時は旧カバーへ戻す → 後始末。
 * persist は、メタの保存まで含めて成否を決める処理。DLsiteへは取りに行かない。
 * キャッシュに無い・画像形式を判定できない・ルート外の作品フォルダー・画像として読めないときは cover=null で persist を呼び、
 * 選んだカバーを適用しなかった理由を coverSkipped に返す。coverUrl が無いときは理由を持たない。
 */
export async function saveWithDlsiteCover<T>(
  source: {
    cache: Pick<DlsiteCache, "getCover">;
    coverUrl: string | null | undefined;
    /** 保存前のメタの coverImage。自分の配置から導いた名前で拡張子だけ違うときは、成功後に消す */
    previousCoverImage?: string | null;
  },
  placement: WorkPlacement,
  root: string,
  persist: (cover: StagedCover | null) => T | Promise<T>,
): Promise<{ value: T; coverSkipped: DlsiteCoverSkipReason | null }> {
  const outcome = source.coverUrl
    ? await stageCachedDlsiteCover(source, source.coverUrl, placement, root)
    : null;
  const staged = outcome?.kind === "staged" ? outcome.handle : null;
  const coverSkipped = outcome?.kind === "skipped" ? outcome.reason : null;
  try {
    const value = await persist(staged?.cover ?? null);
    staged?.settle();
    return { value, coverSkipped };
  } catch (error) {
    try {
      staged?.revert();
    } catch (revertError) {
      dlsiteLogger.error("DLsiteカバーを元に戻せませんでした", {
        error: errorMessage(revertError),
      });
    }
    throw error;
  } finally {
    staged?.discard();
  }
}

type StagingOutcome =
  | { kind: "staged"; handle: StagingHandle }
  | { kind: "skipped"; reason: DlsiteCoverSkipReason };

function skipped(reason: DlsiteCoverSkipReason, mediaRoot?: string): StagingOutcome {
  if (reason !== "not_cached") {
    dlsiteLogger.warn("DLsiteカバーを反映しませんでした", { reason, mediaRoot });
  }
  return { kind: "skipped", reason };
}

interface StagingHandle {
  cover: StagedCover;
  /** 保存に成功したので退避した旧カバーを消す */
  settle(): void;
  /** 保存に失敗したので配置済みなら旧カバーへ戻す */
  revert(): void;
  discard(): void;
}

async function stageCachedDlsiteCover(
  { cache, previousCoverImage }: Parameters<typeof saveWithDlsiteCover>[0],
  coverUrl: string,
  placement: WorkPlacement,
  root: string,
): Promise<StagingOutcome> {
  let normalizedUrl: string;
  try {
    normalizedUrl = normalizeDlsiteCoverUrl(coverUrl);
  } catch {
    return skipped("not_cached");
  }
  const cached = cache.getCover(normalizedUrl);
  if (!cached) return skipped("not_cached");
  if (!sniffImageContentType(cached.body)) return skipped("unreadable", placement.mediaRoot);
  const realWorkDir = resolveWithin(root, placement.mediaRoot);
  if (!realWorkDir) return skipped("outside_root", placement.mediaRoot);
  const readable = await inspectDlsiteCover(cached.body);
  if (!readable) return skipped("unreadable", placement.mediaRoot);
  const { extension, dimensions } = readable;
  const baseName = dlsiteCoverBaseName(placement);
  const fileName = `${baseName}.${extension}`;
  let tmpPath: string;
  try {
    tmpPath = writeTempFile(realWorkDir, baseName, cached.body);
  } catch (error) {
    throw coverSaveFailure(error);
  }
  const finalPath = join(realWorkDir, fileName);
  let placed = false;
  let aside: string | null = null;
  const handle: StagingHandle = {
    cover: {
      fileName,
      dimensions,
      place: () => {
        try {
          aside = setAsideFile(finalPath);
          placed = true;
          commitTempFile(tmpPath, finalPath);
        } catch (error) {
          throw coverSaveFailure(error);
        }
      },
    },
    settle: () => {
      if (aside) removeTempFile(aside);
      if (
        placed &&
        previousCoverImage &&
        previousCoverImage !== fileName &&
        Object.values(COVER_EXTENSION_BY_CONTENT_TYPE).some(
          (ext) => previousCoverImage === `${baseName}.${ext}`,
        )
      ) {
        removeTempFile(join(realWorkDir, previousCoverImage));
      }
    },
    revert: () => {
      if (placed) restoreAsideFile(finalPath, aside);
    },
    discard: () => removeTempFile(tmpPath),
  };
  return { kind: "staged", handle };
}
