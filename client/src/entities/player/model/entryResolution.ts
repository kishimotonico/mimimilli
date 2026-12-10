import { resolveTrackDurationSec, type Work } from "@mimimilli/shared";
import { clamp } from "../../../shared/lib/clamp";
import type { FileQueueEntry, QueueEntry, TrackQueueEntry } from "./queue";

/** 再生準備の結果のうち、鳴らすのに使う作品の事実 */
export type PreparedWork = Pick<Work, "id" | "status" | "variants">;

/** notFound は作品が登録されていない。ほかは作品の状態 */
export type UnavailableCause = "notFound" | Exclude<Work["status"], "ok">;

export type WorkPreparation =
  | { status: "pending"; requestId: number }
  | { status: "ready"; work: PreparedWork }
  /** 作品が無い・再生できない。項目は灰色で残る */
  | { status: "unavailable"; cause: UnavailableCause }
  /** 通信エラー。先回りでは頼み直さず、その項目へ移るか再試行したときに頼み直す */
  | { status: "failed" };

export type Preparations = Readonly<Record<string, WorkPreparation>>;

/** start・end はファイル内の絶対秒 */
export interface TrackMedia {
  file: string;
  start?: number;
  end?: number;
  /** 区間の長さ。未知は null（ファイルの長さが分かってから決まる） */
  durationSec: number | null;
}

/** engine に読み込む1トラック。項目と、鳴らす直前に作品の事実から引いた中身 */
export type LoadedTrack =
  | { kind: "work"; entry: TrackQueueEntry; variantId: string; title: string; media: TrackMedia }
  | { kind: "file"; entry: FileQueueEntry; title: string; media: TrackMedia };

export type EntryResolution =
  | { kind: "ready"; track: LoadedTrack }
  | { kind: "unplayable" }
  | { kind: "preparing" }
  /** failed は前回の準備が通信エラーだった */
  | { kind: "unprepared"; failed: boolean };

export function resolveEntry(entry: QueueEntry, preparations: Preparations): EntryResolution {
  if (entry.kind === "file") {
    return {
      kind: "ready",
      track: {
        kind: "file",
        entry,
        title: entry.label.title,
        media: { file: entry.path, durationSec: null },
      },
    };
  }
  const preparation = preparations[entry.workId];
  if (!preparation) return { kind: "unprepared", failed: false };
  if (preparation.status === "failed") return { kind: "unprepared", failed: true };
  if (preparation.status === "pending") return { kind: "preparing" };
  if (preparation.status === "unavailable") return { kind: "unplayable" };
  for (const variant of preparation.work.variants) {
    const track = variant.tracks.find((candidate) => candidate.id === entry.trackId);
    if (track) {
      return {
        kind: "ready",
        track: {
          kind: "work",
          entry,
          variantId: variant.id,
          title: track.title,
          media: {
            file: track.file,
            start: track.start,
            end: track.end,
            durationSec: track.durationSec,
          },
        },
      };
    }
  }
  return { kind: "unplayable" };
}

/** 鳴らすのに使う事実（状態・構成・トラックの中身）が同じか */
export function hasSamePlaybackFacts(a: PreparedWork, b: PreparedWork): boolean {
  if (a.status !== b.status || a.variants.length !== b.variants.length) return false;
  return a.variants.every((variant, index) => {
    const other = b.variants[index];
    if (!other || other.id !== variant.id || other.tracks.length !== variant.tracks.length) {
      return false;
    }
    return variant.tracks.every((track, trackIndex) => {
      const peer = other.tracks[trackIndex]!;
      return (
        peer.id === track.id &&
        peer.title === track.title &&
        peer.file === track.file &&
        peer.start === track.start &&
        peer.end === track.end &&
        peer.durationSec === track.durationSec
      );
    });
  });
}

export function preparationOf(work: PreparedWork): WorkPreparation {
  return work.status === "ok"
    ? { status: "ready", work }
    : { status: "unavailable", cause: work.status };
}

function isSameTrack(a: LoadedTrack, b: LoadedTrack): boolean {
  if (a.kind === "file" || b.kind === "file") {
    return a.kind === b.kind && a.media.file === b.media.file;
  }
  return a.entry.workId === b.entry.workId && a.entry.trackId === b.entry.trackId;
}

/** 同じ音源ファイルを指すか（区間違いのトラックも含む） */
export function sharesAsset(a: LoadedTrack, b: LoadedTrack): boolean {
  if (a.media.file !== b.media.file) return false;
  if (a.kind === "file" || b.kind === "file") return a.kind === b.kind;
  return a.entry.workId === b.entry.workId;
}

/** 読み込み済みの音源を読み直さず、シークだけで移れるか */
export function reusesAsset(previous: LoadedTrack | null, next: LoadedTrack): boolean {
  return previous !== null && !isSameTrack(previous, next) && sharesAsset(previous, next);
}

export function mediaStart(media: TrackMedia): number {
  return media.start ?? 0;
}

export function mediaDurationSec(media: TrackMedia, fileDurationSec: number | null): number | null {
  if (media.durationSec !== null) return media.durationSec;
  return resolveTrackDurationSec(
    media,
    fileDurationSec === null
      ? { kind: "unprobed" }
      : { kind: "resolved", durationSec: fileDurationSec },
  );
}

export function toRelativeSec(
  audioSec: number,
  media: TrackMedia,
  durationSec: number | null,
): number {
  return clamp(audioSec - mediaStart(media), 0, durationSec ?? Number.POSITIVE_INFINITY);
}

export function toAudioSec(positionSec: number, media: TrackMedia): number {
  return mediaStart(media) + positionSec;
}

export function hasReachedMediaEnd(audioSec: number, media: TrackMedia): boolean {
  return media.end !== undefined && audioSec >= media.end;
}
