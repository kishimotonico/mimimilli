import {
  coverFieldsFromColumns,
  pathBaseName,
  relativeToRoot,
  resolveWorkPlacement,
  toTrackDurationFieldsFromSec,
  workPlacementOf,
} from "@mimimilli/shared";
import type {
  ResolvedVariant,
  ResolvedTrack,
  Resume,
  Work,
  WorkPlacement,
  WorkRecord,
  WorkSummary,
  WorkspacePath,
} from "@mimimilli/shared";
import { SEED_TRACK_NAMES, type FixtureCoverColumns, type SeedVariantSpec } from "./data.ts";
import { fixtureCoverFromColumns } from "./coverDto.ts";
import type { FixtureWorkRecord } from "./data.ts";
import type { WorkReader } from "../../core/workExpansion.ts";
import type { FixtureState, PlaybackIds } from "./state.ts";
import { composeWork, coverColumnsOf, requireFixtureRoot } from "./state.ts";

/** totalDurationSec を trackCount で等分した決定的な durationSec（端数は最終トラックに寄せる） */
function splitDurationSec(totalDurationSec: number, trackCount: number, index: number): number {
  const base = Math.floor(totalDurationSec / trackCount);
  const remainder = totalDurationSec - base * trackCount;
  return index === trackCount - 1 ? base + remainder : base;
}

/** 作品の variant/track 数に対応する安定したIDを割り当てる（初回のみ生成しキャッシュ） */
function ensurePlaybackIds(
  summary: WorkSummary,
  specVariants: SeedVariantSpec[] | undefined,
  playbackIds: Map<string, PlaybackIds>,
): PlaybackIds {
  const cached = playbackIds.get(summary.id);
  if (cached) return cached;

  const trackCounts = specVariants
    ? specVariants.map((p) => p.tracks.length)
    : summary.trackCount > 0
      ? [summary.trackCount]
      : [];
  const ids: PlaybackIds = {
    variants: trackCounts.map((count) => ({
      id: crypto.randomUUID(),
      trackIds: Array.from({ length: count }, () => crypto.randomUUID()),
    })),
  };
  playbackIds.set(summary.id, ids);
  return ids;
}

function buildWorkRecordFromState(state: FixtureState, record: FixtureWorkRecord): WorkRecord {
  return buildFullWork(
    composeWork(state, record),
    workPlacementOf(record.metaPath),
    state.variantSpecs.get(record.id),
    coverColumnsOf(state, record.id),
    state.resumes,
    state.playbackIds,
  );
}

export function buildFullWorkFromState(state: FixtureState, record: FixtureWorkRecord): Work {
  return {
    ...buildWorkRecordFromState(state, record),
    relativePath: fixtureRelativePath(state, record),
  };
}

/** 作品 ID の集合から、あるものをまとめて引く（real の readWorksFromCatalog と同じ口） */
export function readFixtureWorks(state: FixtureState): WorkReader {
  return (workIds) => {
    if (!state.rootFolder) return new Map();
    const wanted = new Set(workIds);
    return new Map(
      state.works
        .filter((record) => wanted.has(record.id))
        .map((record) => [record.id, buildFullWorkFromState(state, record)]),
    );
  };
}

export function fixtureRelativePath(
  state: FixtureState,
  record: Pick<FixtureWorkRecord, "physicalPath">,
): WorkspacePath {
  return relativeToRoot(record.physicalPath, requireFixtureRoot(state));
}

function buildFullWork(
  summary: WorkSummary,
  placement: WorkPlacement,
  specVariants: SeedVariantSpec[] | undefined,
  coverColumns: FixtureCoverColumns,
  resumes: Map<string, Resume>,
  playbackIds: Map<string, PlaybackIds>,
): WorkRecord {
  const ids = ensurePlaybackIds(summary, specVariants, playbackIds);
  const namedTracks = SEED_TRACK_NAMES[summary.id];

  const variants: ResolvedVariant[] = specVariants
    ? specVariants.map((spec, variantIndex) => ({
        id: ids.variants[variantIndex]!.id,
        name: spec.name,
        tracks: spec.tracks.map((track, trackIndex) => ({
          id: ids.variants[variantIndex]!.trackIds[trackIndex]!,
          title: track.title,
          file: track.file,
          start: track.start,
          end: track.end,
          ...toTrackDurationFieldsFromSec(track.durationSec),
        })),
      }))
    : ids.variants.length > 0
      ? [
          {
            id: ids.variants[0]!.id,
            name: "default",
            tracks: Array.from({ length: summary.trackCount }, (_, i) => {
              const durationSec =
                summary.totalDurationSec !== null && summary.totalDurationSec > 0
                  ? splitDurationSec(summary.totalDurationSec, summary.trackCount, i)
                  : null;
              return {
                id: ids.variants[0]!.trackIds[i]!,
                title: namedTracks?.[i] ?? `Track ${i + 1}`,
                file:
                  placement.kind === "audio-file"
                    ? pathBaseName(summary.physicalPath)
                    : `track${String(i + 1).padStart(2, "0")}.mp3`,
                ...toTrackDurationFieldsFromSec(durationSec),
              };
            }),
          },
        ]
      : [];

  const { trackCount: _trackCount, ...rest } = summary;
  const resume = resumes.get(summary.id);
  const coverFields = coverFieldsFromColumns(
    coverColumns.image,
    coverColumns.dimensions?.width ?? null,
    coverColumns.dimensions?.height ?? null,
  );
  const cover = fixtureCoverFromColumns(summary, coverColumns);

  return {
    ...rest,
    cover,
    coverKind: coverFields.coverKind,
    coverImage: coverFields.coverImage,
    defaultVariantId: variants[0]?.id ?? null,
    createdAt: summary.addedAt,
    variants,
    resume: resume ?? null,
  };
}

/** 作品の全variantから file が一致する最初のトラックを探す（audio locateMedia用） */
export function findTrackByFile(work: Work, relPath: string): ResolvedTrack | undefined {
  for (const variant of work.variants) {
    const track = variant.tracks.find((t) => t.file === relPath);
    if (track) return track;
  }
  return undefined;
}

/** scan・登録の境界で配置を検査する。不整合なら shared の resolveWorkPlacement の文言で作品を error にする */
export function checkWorkPlacement(
  state: FixtureState,
  record: FixtureWorkRecord,
): FixtureWorkRecord {
  const resolution = resolveWorkPlacement(record.metaPath, buildWorkRecordFromState(state, record));
  if (resolution.ok) return record;
  return {
    ...record,
    status: "error",
    errorMessage: resolution.message,
    physicalPath: resolution.physicalPath,
  };
}
