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

export interface BuiltEntries {
  entries: QueueEntry[];
  /** 置き換えで始める項目 */
  cursorId: EntryId | null;
  positionSec: number;
  /** 登録されていない作品があった */
  missing: boolean;
}

/** 展開の結果（expansionRequests と同じ順）から項目を組む。再生できない作品は入れない */
export function buildEntries(
  request: QueueRequest,
  expansions: readonly WorkExpansion[],
  newId: () => EntryId,
): BuiltEntries {
  const { items } = request;
  const start = startOf(request);
  const missing = expansions.some((expansion) => !expansion.found);
  const playable = (expansion: WorkExpansion | undefined) =>
    expansion?.found && expansion.status === "ok" ? expansion : null;
  switch (items.kind) {
    case "files": {
      const entries = fileEntries(items.files, newId);
      const index = start.kind === "file" ? start.index : 0;
      return { entries, cursorId: entries[index]?.id ?? null, positionSec: 0, missing };
    }
    case "track": {
      const expansion = playable(expansions[0]);
      const entry = expansion ? singleTrackEntry(expansion, items.trackId, newId) : null;
      return {
        entries: entry ? [entry] : [],
        cursorId: entry?.id ?? null,
        positionSec: 0,
        missing,
      };
    }
    case "works": {
      const entries: QueueEntry[] = [];
      let cursorId: EntryId | null = null;
      let positionSec = 0;
      expansions.forEach((candidate, index) => {
        const expansion = playable(candidate);
        if (!expansion) return;
        const plan = planWholeWork(expansion, index === 0 ? start : HEAD, {
          groupId: newId(),
          newId,
        });
        if (index === 0 && plan.cursorId !== null) {
          cursorId = plan.cursorId;
          positionSec = plan.positionSec;
        }
        entries.push(...plan.entries);
      });
      return { entries, cursorId: cursorId ?? entries[0]?.id ?? null, positionSec, missing };
    }
  }
}
