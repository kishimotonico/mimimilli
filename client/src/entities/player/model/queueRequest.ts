import type {
  VariantChoice,
  WorkExpansion,
  WorkExpansionRequest,
  WorkspacePath,
} from "@mimimilli/shared";
import type { InsertAt } from "./playbackIO";
import {
  fileEntries,
  planWholeWork,
  singleTrackEntry,
  type EntryId,
  type QueueEntry,
  type WorkStart,
} from "./queue";

export interface PlaybackFile {
  path: WorkspacePath;
  title: string;
}

/**
 * キューへ入れる項目。work は作品まるごと（variantId を省くと既定の構成。置き換えで始める作品は
 * 始め方に合う構成）、track は単独のトラック
 */
export type QueueItem =
  | { kind: "work"; workId: string; variantId?: string }
  | { kind: "track"; workId: string; trackId: string }
  | ({ kind: "file" } & PlaybackFile);

/** items[itemIndex] から始める。from は作品の項目にだけ効く */
export interface QueueStart {
  itemIndex: number;
  from: WorkStart;
}

export type QueuePlacement =
  | { kind: "replace"; start: QueueStart }
  | { kind: "insert"; at: InsertAt };

export interface QueueRequest {
  items: readonly QueueItem[];
  place: QueuePlacement;
}

const HEAD: WorkStart = { kind: "head" };

export function startAt(itemIndex: number, from: WorkStart = HEAD): QueueStart {
  return { itemIndex, from };
}

/** ファイルの列でキューを置き換え、index のファイルから鳴らす */
export function playFilesRequest(files: readonly PlaybackFile[], index: number): QueueRequest {
  return {
    items: files.map((file) => ({ kind: "file", ...file })),
    place: { kind: "replace", start: startAt(index) },
  };
}

function startOf(request: QueueRequest): QueueStart | null {
  return request.place.kind === "replace" ? request.place.start : null;
}

function startFor(request: QueueRequest, itemIndex: number): WorkStart {
  const start = startOf(request);
  return start?.itemIndex === itemIndex ? start.from : HEAD;
}

type ExpansionTarget = WorkExpansionRequest["works"][number];

function targetOf(request: QueueRequest, itemIndex: number): ExpansionTarget | null {
  const item = request.items[itemIndex]!;
  switch (item.kind) {
    case "file":
      return null;
    case "track":
      return { workId: item.workId, variant: { kind: "containing", trackId: item.trackId } };
    case "work": {
      const from = startFor(request, itemIndex);
      const variant: VariantChoice =
        item.variantId !== undefined
          ? { kind: "id", variantId: item.variantId }
          : from.kind === "resume"
            ? { kind: "resume" }
            : from.kind === "track"
              ? { kind: "containing", trackId: from.trackId }
              : { kind: "default" };
      return { workId: item.workId, variant };
    }
  }
}

const keyOf = (target: ExpansionTarget) => JSON.stringify([target.workId, target.variant]);

/** 展開を server に頼む作品と構成の選び方。同じ組は1つにまとめ、ファイルは頼まない */
export function expansionRequests(request: QueueRequest): ExpansionTarget[] {
  const targets = new Map<string, ExpansionTarget>();
  request.items.forEach((_, index) => {
    const target = targetOf(request, index);
    if (target && !targets.has(keyOf(target))) targets.set(keyOf(target), target);
  });
  return [...targets.values()];
}

/** enqueue の結果。skipped は入れられなかった項目の数 */
export interface EnqueueResult {
  skipped: number;
}

/** 頼んだ項目を1つも入れられなかった */
export class NothingEnqueuedError extends Error {
  constructor(readonly skipped: number) {
    super(`${skipped}件の作品を入れられませんでした`);
    this.name = "NothingEnqueuedError";
  }
}

export interface BuiltEntries {
  entries: QueueEntry[];
  /** 置き換えで始める項目 */
  cursorId: EntryId | null;
  positionSec: number;
  /** 入れられなかった項目の数（取得の失敗・登録なし・鳴らせない・構成やトラックが無い） */
  skipped: number;
}

interface ItemEntries {
  entries: QueueEntry[];
  cursorId: EntryId | null;
  positionSec: number;
}

/**
 * 展開の結果（expansionRequests と同じ順。null は取得に失敗した作品）から、項目の順に列を組む。
 * 入れられない項目は飛ばして数える。始める項目を飛ばしたときは、そのあとで最初に入った項目から始める
 */
export function buildEntries(
  request: QueueRequest,
  expansions: readonly (WorkExpansion | null)[],
  newId: () => EntryId,
): BuiltEntries {
  const byKey = new Map(
    expansionRequests(request).map((target, index) => [keyOf(target), expansions[index] ?? null]),
  );
  const expansionFor = (itemIndex: number) => {
    const target = targetOf(request, itemIndex);
    const expansion = target ? byKey.get(keyOf(target)) : null;
    return expansion?.found && expansion.status === "ok" ? expansion : null;
  };
  const entriesOf = (item: QueueItem, itemIndex: number): ItemEntries | null => {
    if (item.kind === "file") {
      const [entry] = fileEntries([item], newId);
      return { entries: [entry!], cursorId: entry!.id, positionSec: 0 };
    }
    const expansion = expansionFor(itemIndex);
    if (!expansion) return null;
    if (item.kind === "track") {
      const entry = singleTrackEntry(expansion, item.trackId, newId);
      return entry ? { entries: [entry], cursorId: entry.id, positionSec: 0 } : null;
    }
    const plan = planWholeWork(expansion, startFor(request, itemIndex), {
      groupId: newId(),
      newId,
    });
    return plan.entries.length > 0 ? plan : null;
  };

  const startIndex = startOf(request)?.itemIndex ?? 0;
  const entries: QueueEntry[] = [];
  let start: { cursorId: EntryId | null; positionSec: number } | null = null;
  let skipped = 0;
  for (const [itemIndex, item] of request.items.entries()) {
    const built = entriesOf(item, itemIndex);
    if (!built) {
      skipped += 1;
      continue;
    }
    if (start === null && itemIndex >= startIndex) {
      start =
        itemIndex === startIndex
          ? { cursorId: built.cursorId, positionSec: built.positionSec }
          : { cursorId: built.entries[0]!.id, positionSec: 0 };
    }
    entries.push(...built.entries);
  }
  return {
    entries,
    cursorId: start?.cursorId ?? entries[0]?.id ?? null,
    positionSec: start?.positionSec ?? 0,
    skipped,
  };
}
