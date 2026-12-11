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
  type QueueStart,
} from "./queue";

/** variantId を省くと既定の構成（置き換えの先頭の作品は始め方に合う構成） */
export interface WorkRef {
  workId: string;
  variantId?: string;
}

export interface PlaybackFile {
  path: WorkspacePath;
  title: string;
}

/** キューへ入れるもの。works は作品まるごと、track は単独のトラック */
export type QueueItems =
  | { kind: "works"; works: readonly WorkRef[] }
  | { kind: "track"; workId: string; trackId: string }
  | { kind: "files"; files: readonly PlaybackFile[] };

export type QueuePlacement =
  | { kind: "replace"; start: QueueStart }
  | { kind: "insert"; at: InsertAt };

export interface QueueRequest {
  items: QueueItems;
  place: QueuePlacement;
}

/** ファイルの列でキューを置き換え、index のファイルから鳴らす */
export function playFilesRequest(files: readonly PlaybackFile[], index: number): QueueRequest {
  return {
    items: { kind: "files", files },
    place: { kind: "replace", start: { kind: "file", index } },
  };
}

const HEAD: QueueStart = { kind: "head" };

function startOf(request: QueueRequest): QueueStart {
  return request.place.kind === "replace" ? request.place.start : HEAD;
}

function choiceFor(ref: WorkRef, start: QueueStart): VariantChoice {
  if (ref.variantId !== undefined) return { kind: "id", variantId: ref.variantId };
  if (start.kind === "resume") return { kind: "resume" };
  if (start.kind === "track") return { kind: "containing", trackId: start.trackId };
  return { kind: "default" };
}

/** 展開を server に頼む作品の列。ファイルは頼まない */
export function expansionRequests(request: QueueRequest): WorkExpansionRequest["works"] {
  const { items } = request;
  switch (items.kind) {
    case "works":
      return items.works.map((ref, index) => ({
        workId: ref.workId,
        variant: choiceFor(ref, index === 0 ? startOf(request) : HEAD),
      }));
    case "track":
      return [{ workId: items.workId, variant: { kind: "containing", trackId: items.trackId } }];
    case "files":
      return [];
  }
}

/** enqueue の結果。skipped は入れられなかった作品の数 */
export interface EnqueueResult {
  skipped: number;
}

/** 頼んだ作品を1つも入れられなかった */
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
  /** 入れられなかった作品の数（取得の失敗・登録なし・鳴らせない・構成やトラックが無い） */
  skipped: number;
}

/**
 * 展開の結果（expansionRequests と同じ順。null は取得に失敗した作品）から項目を組む。
 * 入れられない作品は飛ばして数える
 */
export function buildEntries(
  request: QueueRequest,
  expansions: readonly (WorkExpansion | null)[],
  newId: () => EntryId,
): BuiltEntries {
  const { items } = request;
  const start = startOf(request);
  const playable = (expansion: WorkExpansion | null | undefined) =>
    expansion?.found && expansion.status === "ok" ? expansion : null;
  switch (items.kind) {
    case "files": {
      const entries = fileEntries(items.files, newId);
      const index = start.kind === "file" ? start.index : 0;
      return { entries, cursorId: entries[index]?.id ?? null, positionSec: 0, skipped: 0 };
    }
    case "track": {
      const expansion = playable(expansions[0]);
      const entry = expansion ? singleTrackEntry(expansion, items.trackId, newId) : null;
      return {
        entries: entry ? [entry] : [],
        cursorId: entry?.id ?? null,
        positionSec: 0,
        skipped: entry ? 0 : 1,
      };
    }
    case "works": {
      const entries: QueueEntry[] = [];
      let cursorId: EntryId | null = null;
      let positionSec = 0;
      let skipped = 0;
      expansions.forEach((candidate, index) => {
        const expansion = playable(candidate);
        const plan = expansion
          ? planWholeWork(expansion, index === 0 ? start : HEAD, { groupId: newId(), newId })
          : null;
        if (!plan || plan.entries.length === 0) {
          skipped += 1;
          return;
        }
        if (index === 0 && plan.cursorId !== null) {
          cursorId = plan.cursorId;
          positionSec = plan.positionSec;
        }
        entries.push(...plan.entries);
      });
      return { entries, cursorId: cursorId ?? entries[0]?.id ?? null, positionSec, skipped };
    }
  }
}
