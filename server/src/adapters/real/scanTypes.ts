import type {
  MetaFile,
  NormalizedTag,
  UrlEntry,
  Work,
  WorkPlacementResolution,
} from "@mimimilli/shared";
import type { MetaParseError } from "./meta.ts";
import type { CoverColumns, ScanWorkState } from "./workRowMapping.ts";
import type { WorkRevisions } from "./fingerprint.ts";

export interface ProjectOptions {
  /** トラック構成が変わらない変更のとき true。計測済みの音声の長さ（サイズと更新時刻が同じ）を再利用する */
  reuseProbeCache?: boolean;
}

export type ProjectOutcome =
  | {
      status: "published";
      snapshot: { meta: MetaFile; bytes: Buffer; sourceRevision: string };
    }
  | {
      status: "unpublished";
      reason: "source_changed";
      snapshot: { meta: MetaFile; bytes: Buffer; sourceRevision: string };
      currentSourceRevision: string | null;
    }
  | {
      status: "unpublished";
      reason: "error";
      snapshot: { meta: MetaFile; bytes: Buffer; sourceRevision: string };
    };

/** 既存メタへ当てる差分。未指定の項目は触らない */
export interface RestoreMetaPatch {
  title?: string;
  tags?: string[];
  urls?: UrlEntry[];
  coverImage?: string | null;
  dlsite?: MetaFile["dlsite"];
}

export interface RegisterWorkOptions {
  title: string;
  tags?: NormalizedTag[];
  urls?: UrlEntry[];
  coverImage?: string | null;
  dlsite: MetaFile["dlsite"];
}

export interface PreparedMeta {
  kind: "ok";
  metaPath: string;
  meta: MetaFile;
  placement: WorkPlacementResolution;
  bytes: Buffer;
  revisions: WorkRevisions;
  cachedRevisions: WorkRevisions | undefined;
  /** DB上の前回スキャン時の status。error は fingerprint スキップの対象外。 */
  cachedStatus: Work["status"] | undefined;
  /** カバー欠損判定（DBの寸法充足状況）。false ならfingerprint一致でも再処理が必要。 */
  coverSatisfied: boolean;
  /** 配置が整合し、catalogに記録済みのmeta_pathと同じか。false なら再処理が必要。 */
  placementSettled: boolean;
}

export interface PreparedError {
  kind: "error";
  metaPath: string;
  error: MetaParseError;
}

export interface PreparedSkip {
  kind: "skip";
  metaPath: string;
  id: string;
}

export interface PreparedIdentityConflict {
  kind: "identity_conflict";
  metaPath: string;
  workId: string;
}

export type PreparedEntry = PreparedMeta | PreparedError | PreparedSkip | PreparedIdentityConflict;

/** fingerprint 一致・カバー充足・配置が記録どおりのとき増分スキャンでスキップできるか。 */
export function canSkipIncremental(
  full: boolean,
  cachedFingerprint: WorkRevisions | undefined,
  revisions: WorkRevisions,
  coverSatisfied: boolean,
  cachedStatus: Work["status"] | undefined,
  placementSettled: boolean,
): boolean {
  if (full) return false;
  if (cachedStatus === "error") return false;
  if (!placementSettled) return false;
  return (
    cachedFingerprint?.sourceRevision === revisions.sourceRevision &&
    cachedFingerprint.projectionRevision === revisions.projectionRevision &&
    cachedFingerprint.mediaRevision === revisions.mediaRevision &&
    coverSatisfied
  );
}

export function isCoverSatisfied(
  coverImage: string | null,
  cachedCover: CoverColumns | undefined,
): boolean {
  return coverImage === null ? cachedCover?.image == null : cachedCover?.dimensions != null;
}

export function coverSatisfiedForState(
  meta: Pick<MetaFile, "coverImage">,
  state: ScanWorkState | undefined,
): boolean {
  return isCoverSatisfied(meta.coverImage, state?.cover);
}
