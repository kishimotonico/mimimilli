import { z } from "zod";
import { resumeSchema, selectDefaultVariant, workStatusSchema, type Work } from "./work.ts";

/** POST /api/works/expansion の1回で展開できる作品の数 */
export const WORK_EXPANSION_MAX_WORKS = 100;

/** 展開する構成の選び方 */
export const variantChoiceSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("default") }),
  z.strictObject({ kind: z.literal("id"), variantId: z.string().min(1) }),
  /** そのトラックを含む構成 */
  z.strictObject({ kind: z.literal("containing"), trackId: z.string().min(1) }),
  /** 続きからの構成。続きからが無いか構成から外れていれば既定の構成 */
  z.strictObject({ kind: z.literal("resume") }),
]);
export type VariantChoice = z.infer<typeof variantChoiceSchema>;

/** 展開の頼み方。構成を1つ選ぶか、構成を問わず指定のトラックだけを返させる（トラック ID は作品の中で一意） */
export const expansionChoiceSchema = z.discriminatedUnion("kind", [
  variantChoiceSchema,
  z.strictObject({ kind: z.literal("tracks"), trackIds: z.array(z.string().min(1)).min(1) }),
]);
export type ExpansionChoice = z.infer<typeof expansionChoiceSchema>;

/** works の数（作品ごとの頼み方の数）は上限まで。tracks のトラックの数は上限に数えない */
export const workExpansionRequestSchema = z.strictObject({
  works: z
    .array(z.strictObject({ workId: z.string().min(1), variant: expansionChoiceSchema }))
    .min(1)
    .max(WORK_EXPANSION_MAX_WORKS),
});
export type WorkExpansionRequest = z.infer<typeof workExpansionRequestSchema>;

export const expansionTrackSchema = z.object({
  id: z.string(),
  title: z.string(),
  /** 構成の中の番号（1から） */
  number: z.number().int().positive(),
  durationSec: z.number().finite().positive().nullable(),
});
export type ExpansionTrack = z.infer<typeof expansionTrackSchema>;

export const foundWorkExpansionSchema = z.object({
  workId: z.string(),
  found: z.literal(true),
  title: z.string(),
  /** カバーの版。表示できるカバーが無ければ null */
  coverVersion: z.string().nullable(),
  status: workStatusSchema,
  resume: resumeSchema.nullable(),
  /**
   * 選んだ構成。見つからなければ null で、tracks は空。tracks で頼んだときは構成を選ばないので null で、
   * tracks は見つかったトラックだけを頼んだ順に持つ（number はそれぞれの構成の中の番号）
   */
  variantId: z.string().nullable(),
  /** 選んだ構成が、その作品の既定の構成か。tracks で頼んだとき・構成が見つからないときは false */
  isDefaultVariant: z.boolean(),
  tracks: z.array(expansionTrackSchema),
});
export type FoundWorkExpansion = z.infer<typeof foundWorkExpansionSchema>;

export const workExpansionSchema = z.discriminatedUnion("found", [
  z.object({ workId: z.string(), found: z.literal(false) }),
  foundWorkExpansionSchema,
]);
export type WorkExpansion = z.infer<typeof workExpansionSchema>;

/** works は要求と同じ順・同じ数 */
export const workExpansionResponseSchema = z.object({ works: z.array(workExpansionSchema) });
export type WorkExpansionResponse = z.infer<typeof workExpansionResponseSchema>;

export type ExpansionSource = Pick<
  Work,
  "id" | "title" | "cover" | "status" | "resume" | "variants" | "defaultVariantId"
>;

function variantContaining<V extends { tracks: readonly { id: string }[] }>(
  variants: readonly V[],
  trackId: string,
): V | null {
  return variants.find((variant) => variant.tracks.some((track) => track.id === trackId)) ?? null;
}

export function chooseVariant(
  work: ExpansionSource,
  choice: VariantChoice,
): ExpansionSource["variants"][number] | null {
  const fallback = () => selectDefaultVariant(work.variants, work.defaultVariantId);
  switch (choice.kind) {
    case "default":
      return fallback();
    case "id":
      return work.variants.find((variant) => variant.id === choice.variantId) ?? null;
    case "containing":
      return variantContaining(work.variants, choice.trackId);
    case "resume": {
      const { resume } = work;
      const variant = resume ? work.variants.find((v) => v.id === resume.variantId) : undefined;
      return variant?.tracks.some((track) => track.id === resume?.trackId) ? variant : fallback();
    }
  }
}

type SourceTrack = ExpansionSource["variants"][number]["tracks"][number];

function expansionTrack(track: SourceTrack, index: number): ExpansionTrack {
  return { id: track.id, title: track.title, number: index + 1, durationSec: track.durationSec };
}

function requestedTracks(work: ExpansionSource, trackIds: readonly string[]): ExpansionTrack[] {
  const found = new Map<string, ExpansionTrack>();
  for (const variant of work.variants) {
    variant.tracks.forEach((track, index) => {
      if (!found.has(track.id)) found.set(track.id, expansionTrack(track, index));
    });
  }
  return [...new Set(trackIds)].flatMap((id) => found.get(id) ?? []);
}

export function toWorkExpansion(
  work: ExpansionSource,
  choice: ExpansionChoice,
): FoundWorkExpansion {
  const base = {
    workId: work.id,
    found: true as const,
    title: work.title,
    coverVersion: work.cover?.version ?? null,
    status: work.status,
    resume: work.resume,
  };
  if (choice.kind === "tracks") {
    return {
      ...base,
      variantId: null,
      isDefaultVariant: false,
      tracks: requestedTracks(work, choice.trackIds),
    };
  }
  const variant = chooseVariant(work, choice);
  return {
    ...base,
    variantId: variant?.id ?? null,
    isDefaultVariant:
      variant !== null &&
      variant.id === selectDefaultVariant(work.variants, work.defaultVariantId)?.id,
    tracks: (variant?.tracks ?? []).map(expansionTrack),
  };
}
