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

export const workExpansionRequestSchema = z.strictObject({
  works: z
    .array(z.strictObject({ workId: z.string().min(1), variant: variantChoiceSchema }))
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
  /** 選んだ構成。見つからなければ null で、tracks は空 */
  variantId: z.string().nullable(),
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

export function toWorkExpansion(work: ExpansionSource, choice: VariantChoice): FoundWorkExpansion {
  const variant = chooseVariant(work, choice);
  return {
    workId: work.id,
    found: true,
    title: work.title,
    coverVersion: work.cover?.version ?? null,
    status: work.status,
    resume: work.resume,
    variantId: variant?.id ?? null,
    tracks: (variant?.tracks ?? []).map((track, index) => ({
      id: track.id,
      title: track.title,
      number: index + 1,
      durationSec: track.durationSec,
    })),
  };
}
