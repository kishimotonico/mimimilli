import { resolveEntry, type LoadedTrack } from "./entryResolution";
import type { Preparations } from "./preparationLedger";
import {
  entriesAfter,
  entriesBefore,
  findEntry,
  type EntryId,
  type Queue,
  type QueueEntry,
} from "./queue";

export type MoveTarget =
  | { kind: "load"; track: LoadedTrack; positionSec: number }
  /** prepareWorkId は準備を頼む作品。準備中なら null */
  | { kind: "await"; entry: QueueEntry; positionSec: number; prepareWorkId: string | null }
  | { kind: "none" };

export interface MoveDecision {
  target: MoveTarget;
  /** 再生できないと分かっていて飛ばした項目 */
  skipped: QueueEntry[];
}

/**
 * 候補を順に見て、最初に鳴らせる項目を移り先にする。再生できないと分かっている項目は飛ばし、
 * 準備が要る項目では準備を待つ。positionSec は候補の先頭（狙った項目）を鳴らすときの位置で、飛ばした先は0秒から
 */
export function decideMove(
  candidates: readonly QueueEntry[],
  preparations: Preparations,
  positionSec: number,
): MoveDecision {
  for (const [index, entry] of candidates.entries()) {
    const resolution = resolveEntry(entry, preparations);
    if (resolution.kind === "unplayable") continue;
    const skipped = candidates.slice(0, index);
    const at = index === 0 ? positionSec : 0;
    if (resolution.kind === "ready") {
      return { target: { kind: "load", track: resolution.track, positionSec: at }, skipped };
    }
    const prepareWorkId =
      resolution.kind === "unprepared" && entry.kind === "track" ? entry.workId : null;
    return { target: { kind: "await", entry, positionSec: at, prepareWorkId }, skipped };
  }
  return { target: { kind: "none" }, skipped: [...candidates] };
}

/** 先回りで準備する作品。次に鳴らす項目が準備前ならその作品。通信エラーだった作品は頼み直さない */
export function prefetchTarget(
  upcoming: readonly QueueEntry[],
  preparations: Preparations,
): string | null {
  const { target } = decideMove(upcoming, preparations, 0);
  if (target.kind !== "await" || target.prepareWorkId === null) return null;
  return preparations[target.prepareWorkId]?.status === "failed" ? null : target.prepareWorkId;
}

/** 現在の項目より後ろ。キューのリピートなら先頭へ回る */
export function upcoming(queue: Queue): QueueEntry[] {
  return queue.cursorId === null
    ? []
    : entriesAfter(queue, queue.cursorId, queue.repeat === "queue");
}

/** entryId 自身と、その先（向きに沿って）の項目 */
export function candidatesFrom(
  queue: Queue,
  entryId: EntryId,
  direction: "forward" | "backward",
): QueueEntry[] {
  const self = findEntry(queue, entryId);
  if (!self) return [];
  return direction === "forward"
    ? [self, ...entriesAfter(queue, entryId, queue.repeat === "queue")]
    : [self, ...entriesBefore(queue, entryId)];
}
