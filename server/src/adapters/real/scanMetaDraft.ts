import type { MetaFile, NormalizedTag, Track, UrlEntry } from "@mimimilli/shared";
import { emptyMetaDlsiteState } from "@mimimilli/shared";
import { buildDefaultTracks, findCoverImage } from "./scanAudio.ts";

export function createDraftMetaFile(
  workDir: string,
  fields: {
    id: string;
    title: string;
    urls?: UrlEntry[];
    tags?: NormalizedTag[];
    coverImage?: string | null;
    dlsite?: MetaFile["dlsite"];
    tracks?: Track[];
  },
): MetaFile {
  const tracks = fields.tracks ?? buildDefaultTracks(workDir);
  const variantId = tracks.length > 0 ? crypto.randomUUID() : null;
  return {
    formatVersion: 1,
    id: fields.id,
    title: fields.title,
    urls: fields.urls ?? [],
    tags: fields.tags ?? [],
    coverImage: fields.coverImage !== undefined ? fields.coverImage : findCoverImage(workDir),
    variants: variantId ? [{ id: variantId, name: "default", tracks }] : [],
    defaultVariantId: variantId,
    createdAt: new Date().toISOString(),
    dlsite: fields.dlsite ?? emptyMetaDlsiteState(),
  };
}
