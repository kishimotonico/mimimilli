import { selectDefaultVariant, type Work } from "./work.ts";

export type WholeVia = "work" | "resume" | "playlist" | "enqueue";

/** 作品まるごとで入った項目の印。入れた時点で決まり、あとから変えない */
export interface WholeMark {
  /** 作品まるごとで1回入れるたびに振る */
  groupId: string;
  /** 展開した時点で、その variant の最後のトラックだったか */
  final: boolean;
  via: WholeVia;
}

export interface WholeWorkTrack {
  workId: string;
  trackId: string;
  whole: WholeMark;
  label: { title: string; workTitle: string };
}

export type WholeWorkSource = Pick<Work, "id" | "title" | "variants" | "defaultVariantId">;

/**
 * 作品まるごとをトラックの列へ展開する。構成は既定の variant。variantId を渡すとその構成を使う（続きからの構成）。
 * 構成が見つからなければ空の列。
 */
export function expandWholeWork(
  work: WholeWorkSource,
  options: { groupId: string; via: WholeVia; variantId?: string },
): WholeWorkTrack[] {
  const variant =
    options.variantId === undefined
      ? selectDefaultVariant(work.variants, work.defaultVariantId)
      : (work.variants.find((candidate) => candidate.id === options.variantId) ?? null);
  if (!variant) return [];
  const lastIndex = variant.tracks.length - 1;
  return variant.tracks.map((track, index) => ({
    workId: work.id,
    trackId: track.id,
    whole: { groupId: options.groupId, final: index === lastIndex, via: options.via },
    label: { title: track.title, workTitle: work.title },
  }));
}
