import { workspacePath, type ResolvedTrack, type Work } from "@mimimilli/shared";
import type {
  FileQueueEntry,
  TrackLabel,
  TrackQueueEntry,
  WholeStart,
} from "../../src/entities/player/model/queue";
import { buildWork, testUuid } from "./builders";

/** n 番目の作品。トラックは区間を持たない別々のファイル（segments を渡すと同じファイルの区間） */
export function queueWork(
  n: number,
  trackCount: number,
  options: { segments?: boolean; resume?: Work["resume"] } = {},
): Work {
  const tracks: ResolvedTrack[] = Array.from({ length: trackCount }, (_, i) => ({
    id: trackId(n, i),
    title: `w${n}-t${i}`,
    file: options.segments ? "all.wav" : `t${i}.wav`,
    ...(options.segments ? { start: i * 10, end: (i + 1) * 10 } : {}),
    durationSec: 10,
    durationKind: "resolved",
  }));
  return buildWork({
    id: `work-${n}`,
    title: `作品${n}`,
    defaultVariantId: variantId(n),
    variants: [{ id: variantId(n), name: "本編", tracks }],
    resume: options.resume ?? null,
  });
}

export function variantId(n: number): string {
  return testUuid(n * 100);
}

export function trackId(n: number, i: number): string {
  return testUuid(n * 100 + i + 1);
}

/** queueWork の i 番目のトラックの控え */
export function trackLabelOf(n: number, i: number): TrackLabel {
  return {
    title: `w${n}-t${i}`,
    workTitle: `作品${n}`,
    number: i + 1,
    durationSec: 10,
    coverVersion: null,
  };
}

/** 作品まるごとの項目。id は `w{n}t{i}` */
export function wholeEntries(
  n: number,
  trackCount: number,
  groupId = `g${n}`,
  startedFrom: WholeStart = "head",
  isDefaultVariant = true,
): TrackQueueEntry[] {
  return Array.from({ length: trackCount }, (_, i) => ({
    id: `w${n}t${i}`,
    kind: "track",
    workId: `work-${n}`,
    trackId: trackId(n, i),
    whole: { groupId, final: i === trackCount - 1, startedFrom, isDefaultVariant },
    label: trackLabelOf(n, i),
  }));
}

export function singleEntry(n: number, i: number, id = `s${n}t${i}`): TrackQueueEntry {
  return {
    id,
    kind: "track",
    workId: `work-${n}`,
    trackId: trackId(n, i),
    whole: null,
    label: trackLabelOf(n, i),
  };
}

export function fileEntry(name: string): FileQueueEntry {
  return {
    id: `f-${name}`,
    kind: "file",
    path: workspacePath(`dir/${name}`),
    label: { title: name },
  };
}
