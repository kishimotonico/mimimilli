import { selectDefaultVariant } from "@mimimilli/shared";
import type { Work } from "../../work/model";
import type { PlaybackTrack } from "./trackTime";

export interface ResumePlayback {
  variantId: string;
  tracks: PlaybackTrack[];
  trackIndex: number;
  /** トラック相対の再開位置。 */
  positionSec: number;
}

/** 作品の保存済み再開位置を、再生開始に使うバージョン・トラック・位置へ解決する。 */
export function resolveResume(work: Work): ResumePlayback | null {
  const defaultVariant = selectDefaultVariant(work.variants, work.defaultVariantId);
  const persisted = work.resume;
  const persistedVariant = persisted
    ? work.variants.find((candidate) => candidate.id === persisted.variantId)
    : undefined;
  const persistedTrackIndex =
    persisted && persistedVariant
      ? persistedVariant.tracks.findIndex((candidate) => candidate.id === persisted.trackId)
      : -1;
  const hasValidResume =
    persisted !== null && persistedVariant !== undefined && persistedTrackIndex >= 0;
  const variant = hasValidResume ? persistedVariant : defaultVariant;
  if (!variant || variant.tracks.length === 0) return null;

  return {
    variantId: variant.id,
    tracks: variant.tracks,
    trackIndex: hasValidResume ? persistedTrackIndex : 0,
    positionSec: hasValidResume ? persisted.offsetSec : 0,
  };
}
