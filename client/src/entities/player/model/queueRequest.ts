import type {
  ExpansionChoice,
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

/** 置き換えで始める項目。item はその項目の頭から、work は作品の項目を from で始める */
export type QueueStart =
  | { kind: "item"; itemIndex: number }
  | { kind: "work"; itemIndex: number; from: WorkStart };

export type QueuePlacement =
  | { kind: "replace"; start: QueueStart }
  | { kind: "insert"; at: InsertAt };

export interface QueueRequest {
  items: readonly QueueItem[];
  place: QueuePlacement;
}

const HEAD: WorkStart = { kind: "head" };

export function startAt(itemIndex: number): QueueStart {
  return { kind: "item", itemIndex };
}

export function startWorkAt(itemIndex: number, from: WorkStart): QueueStart {
  return { kind: "work", itemIndex, from };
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
  return start?.kind === "work" && start.itemIndex === itemIndex ? start.from : HEAD;
}

function variantChoiceOf(
  item: Extract<QueueItem, { kind: "work" }>,
  from: WorkStart,
): ExpansionChoice {
  if (item.variantId !== undefined) return { kind: "id", variantId: item.variantId };
  if (from.kind === "resume") return { kind: "resume" };
  if (from.kind === "track") return { kind: "containing", trackId: from.trackId };
  return { kind: "default" };
}

type ExpansionTarget = WorkExpansionRequest["works"][number];

/** server へ頼む展開と、項目ごとに使う展開の位置（ファイルは null） */
export interface ExpansionPlan {
  targets: ExpansionTarget[];
  targetOfItem: (number | null)[];
}

/**
 * 展開の頼み方を決める。作品の項目は同じ作品と構成の選び方の組を1つにまとめ、トラックの項目は
 * 作品ごとに1つ（トラック ID の集合）にまとめる。始める項目を作品として始める指定が作品でない項目を指していれば投げる
 */
export function planExpansion(request: QueueRequest): ExpansionPlan {
  const start = startOf(request);
  if (start && request.items[start.itemIndex] === undefined) {
    throw new Error("始める項目が範囲外です");
  }
  if (start?.kind === "work" && request.items[start.itemIndex]?.kind !== "work") {
    throw new Error("作品の始め方は作品の項目にだけ指定できます");
  }
  const targets: ExpansionTarget[] = [];
  const byKey = new Map<string, number>();
  const trackIdsOf = new Map<string, string[]>();
  const targetOfItem = request.items.map((item, itemIndex) => {
    if (item.kind === "file") return null;
    const choice: ExpansionChoice =
      item.kind === "track"
        ? { kind: "tracks", trackIds: [] }
        : variantChoiceOf(item, startFor(request, itemIndex));
    const key = JSON.stringify([item.workId, choice.kind === "tracks" ? "tracks" : choice]);
    let index = byKey.get(key);
    if (index === undefined) {
      index = targets.push({ workId: item.workId, variant: choice }) - 1;
      byKey.set(key, index);
      if (choice.kind === "tracks") trackIdsOf.set(key, choice.trackIds);
    }
    if (item.kind === "track") {
      const trackIds = trackIdsOf.get(key)!;
      if (!trackIds.includes(item.trackId)) trackIds.push(item.trackId);
    }
    return index;
  });
  return { targets, targetOfItem };
}

/** enqueue の結果。skipped は入れられなかった項目の数 */
export interface EnqueueResult {
  skipped: number;
}

export function skippedMessage(skipped: number): string {
  return `${skipped}件はキューに入れられませんでした`;
}

/** 頼んだ項目を1つも入れられなかった */
export class NothingEnqueuedError extends Error {
  constructor(readonly skipped: number) {
    super(skippedMessage(skipped));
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
 * 展開の結果（plan.targets と同じ順。null は取得に失敗した作品）から、項目の順に列を組む。
 * 入れられない項目は飛ばして数える。始める項目を飛ばしたときは、そのあとで最初に入った項目から始める
 */
export function buildEntries(
  request: QueueRequest,
  plan: ExpansionPlan,
  expansions: readonly (WorkExpansion | null)[],
  newId: () => EntryId,
): BuiltEntries {
  const expansionFor = (itemIndex: number) => {
    const target = plan.targetOfItem[itemIndex];
    const expansion = target === null || target === undefined ? null : expansions[target];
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
    const built = planWholeWork(expansion, startFor(request, itemIndex), {
      groupId: newId(),
      newId,
    });
    return built.entries.length > 0 ? built : null;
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
