import {
  expandWholeWork,
  type WholeMark,
  type WholeVia,
  type Work,
  type WorkspacePath,
} from "@mimimilli/shared";

export type EntryId = string;
export type RepeatMode = "off" | "track" | "queue";

export interface TrackQueueEntry {
  id: EntryId;
  kind: "track";
  workId: string;
  trackId: string;
  /** null は単独で入ったトラック */
  whole: WholeMark | null;
  /** 詳細キャッシュに無い間だけ使う表示名の控え */
  label: { title: string; workTitle: string };
}

export interface FileQueueEntry {
  id: EntryId;
  kind: "file";
  path: WorkspacePath;
  label: { title: string };
}

export type QueueEntry = TrackQueueEntry | FileQueueEntry;

export interface Queue {
  entries: readonly QueueEntry[];
  /** 空のときだけ null */
  cursorId: EntryId | null;
  repeat: RepeatMode;
}

export function emptyQueue(repeat: RepeatMode = "off"): Queue {
  return { entries: [], cursorId: null, repeat };
}

export function findEntry(queue: Queue, entryId: EntryId | null): QueueEntry | null {
  if (entryId === null) return null;
  return queue.entries.find((entry) => entry.id === entryId) ?? null;
}

export function currentEntry(queue: Queue): QueueEntry | null {
  return findEntry(queue, queue.cursorId);
}

function indexOf(queue: Queue, entryId: EntryId | null): number {
  if (entryId === null) return -1;
  return queue.entries.findIndex((entry) => entry.id === entryId);
}

/** fromId より後ろの項目を順に。wrap のときは先頭へ回り、fromId 自身で終わる */
export function entriesAfter(queue: Queue, fromId: EntryId, wrap: boolean): QueueEntry[] {
  const index = indexOf(queue, fromId);
  if (index < 0) return [];
  const after = queue.entries.slice(index + 1);
  return wrap ? [...after, ...queue.entries.slice(0, index + 1)] : after;
}

/** fromId より前の項目を近い順に */
export function entriesBefore(queue: Queue, fromId: EntryId): QueueEntry[] {
  const index = indexOf(queue, fromId);
  if (index <= 0) return [];
  return queue.entries.slice(0, index).reverse();
}

/** 空のキューへ足したときは先頭を現在位置にする */
function withEntries(queue: Queue, entries: readonly QueueEntry[]): Queue {
  return {
    ...queue,
    entries,
    cursorId: queue.cursorId ?? entries[0]?.id ?? null,
  };
}

export function appendEntries(queue: Queue, added: readonly QueueEntry[]): Queue {
  if (added.length === 0) return queue;
  return withEntries(queue, [...queue.entries, ...added]);
}

/**
 * 現在の項目の直後へ入れる。anchor（直前に「次に再生」で入れた最後の項目）が現在の項目より後ろに
 * 残っていれば、その後ろへ入れて押した順に並べる。戻り値の anchor は次に使う位置。
 */
export function insertNext(
  queue: Queue,
  added: readonly QueueEntry[],
  anchor: EntryId | null,
): { queue: Queue; anchor: EntryId | null } {
  const last = added[added.length - 1];
  if (!last) return { queue, anchor };
  const cursorIndex = indexOf(queue, queue.cursorId);
  const anchorIndex = indexOf(queue, anchor);
  const at = (anchorIndex > cursorIndex ? anchorIndex : cursorIndex) + 1;
  const entries = [...queue.entries.slice(0, at), ...added, ...queue.entries.slice(at)];
  return { queue: withEntries(queue, entries), anchor: last.id };
}

/** キューの中の項目を「次に再生」と同じ位置へ動かす。現在の項目は動かさない */
export function moveToNext(
  queue: Queue,
  entryIds: readonly EntryId[],
  anchor: EntryId | null,
): { queue: Queue; anchor: EntryId | null } {
  const moving = new Set(entryIds);
  if (queue.cursorId !== null) moving.delete(queue.cursorId);
  const moved = queue.entries.filter((entry) => moving.has(entry.id));
  if (moved.length === 0 || queue.cursorId === null) return { queue, anchor };
  const rest = { ...queue, entries: queue.entries.filter((entry) => !moving.has(entry.id)) };
  const inserted = insertNext(rest, moved, moving.has(anchor ?? "") ? null : anchor);
  if (inserted.queue.entries.every((entry, index) => entry === queue.entries[index])) {
    return { queue, anchor: inserted.anchor };
  }
  return inserted;
}

/** entryIds をキューの中の順を保ったまま beforeId の直前へ動かす。null は末尾。beforeId が動かす側に入っていれば何もしない */
export function moveEntries(
  queue: Queue,
  entryIds: readonly EntryId[],
  beforeId: EntryId | null,
): Queue {
  const moving = new Set(entryIds);
  if (beforeId !== null && (moving.has(beforeId) || indexOf(queue, beforeId) < 0)) return queue;
  const moved = queue.entries.filter((entry) => moving.has(entry.id));
  if (moved.length === 0) return queue;
  const rest = queue.entries.filter((entry) => !moving.has(entry.id));
  const at = beforeId === null ? rest.length : rest.findIndex((entry) => entry.id === beforeId);
  const entries = [...rest.slice(0, at), ...moved, ...rest.slice(at)];
  if (entries.every((entry, index) => entry === queue.entries[index])) return queue;
  return { ...queue, entries };
}

export interface HeadingRun {
  /** file の連続は null */
  workId: string | null;
  /** file の連続のフォルダー（root 直下は ""）。作品のトラックは null */
  folder: string | null;
  entryIds: EntryId[];
}

export function folderOf(path: WorkspacePath): string {
  const slash = path.lastIndexOf("/");
  return slash < 0 ? "" : path.slice(0, slash);
}

/** 一覧の見出しの単位。同じ作品のトラック（または同じフォルダーのファイル）が続くところを1つにまとめる */
export function headingRuns(entries: readonly QueueEntry[]): HeadingRun[] {
  const runs: HeadingRun[] = [];
  for (const entry of entries) {
    const workId = entry.kind === "track" ? entry.workId : null;
    const folder = entry.kind === "file" ? folderOf(entry.path) : null;
    const last = runs[runs.length - 1];
    if (last && last.workId === workId && last.folder === folder) last.entryIds.push(entry.id);
    else runs.push({ workId, folder, entryIds: [entry.id] });
  }
  return runs;
}

export function headingRunOf(entries: readonly QueueEntry[], entryId: EntryId): EntryId[] {
  return headingRuns(entries).find((run) => run.entryIds.includes(entryId))?.entryIds ?? [];
}

/**
 * entryIds を外す。現在の項目を外したときは、残った項目のうち元の並びで後ろにある最初の項目
 * （wrap なら先頭へ回る）を現在位置にし、無ければ残った最後の項目にする。
 */
export function removeEntries(
  queue: Queue,
  entryIds: readonly EntryId[],
  wrap: boolean,
): { queue: Queue; cursor: "kept" | "advanced" | "fellBack" | "emptied" } {
  const removing = new Set(entryIds);
  const entries = queue.entries.filter((entry) => !removing.has(entry.id));
  if (entries.length === queue.entries.length) return { queue, cursor: "kept" };
  if (entries.length === 0) return { queue: emptyQueue(queue.repeat), cursor: "emptied" };
  if (queue.cursorId === null || !removing.has(queue.cursorId)) {
    return { queue: { ...queue, entries }, cursor: "kept" };
  }
  const next = entriesAfter(queue, queue.cursorId, wrap).find((entry) => !removing.has(entry.id));
  if (next) return { queue: { ...queue, entries, cursorId: next.id }, cursor: "advanced" };
  return {
    queue: { ...queue, entries, cursorId: entries[entries.length - 1]!.id },
    cursor: "fellBack",
  };
}

export function entryIdsAfterCursor(queue: Queue): EntryId[] {
  if (queue.cursorId === null) return [];
  return entriesAfter(queue, queue.cursorId, false).map((entry) => entry.id);
}

/**
 * 作品ページのトラック行を押したときの移り先。現在の項目が同じ作品のまるごとで、同じ groupId に
 * その行があればその項目。無ければ null（作品まるごとで置き換える）。
 */
export function trackRowTarget(queue: Queue, workId: string, trackId: string): EntryId | null {
  const current = currentEntry(queue);
  if (current?.kind !== "track" || current.workId !== workId || current.whole === null) {
    return null;
  }
  const groupId = current.whole.groupId;
  const target = queue.entries.find(
    (entry) =>
      entry.kind === "track" && entry.whole?.groupId === groupId && entry.trackId === trackId,
  );
  return target?.id ?? null;
}

/** ファイルの列でキューを組む。startIndex の項目を現在位置にする */
export function planFiles(
  files: readonly { path: WorkspacePath; title: string }[],
  startIndex: number,
  newId: () => EntryId,
): { entries: FileQueueEntry[]; cursorId: EntryId } | null {
  const entries = files.map(
    (file): FileQueueEntry => ({
      id: newId(),
      kind: "file",
      path: file.path,
      label: { title: file.title },
    }),
  );
  const cursor = entries[startIndex];
  return cursor ? { entries, cursorId: cursor.id } : null;
}

export type WholeWorkStart =
  | { kind: "head" }
  | { kind: "track"; trackId: string }
  | { kind: "resume" };

export interface WholeWorkPlan {
  entries: TrackQueueEntry[];
  cursorId: EntryId;
  /** トラック相対の開始位置 */
  positionSec: number;
}

function variantIdContaining(work: Work, trackId: string): string | null {
  return (
    work.variants.find((variant) => variant.tracks.some((track) => track.id === trackId))?.id ??
    null
  );
}

/** 作品まるごとの項目の列。variantId を省くと既定の構成 */
export function wholeWorkEntries(
  work: Work,
  options: { groupId: string; via: WholeVia; newId: () => EntryId; variantId?: string },
): TrackQueueEntry[] {
  return expandWholeWork(work, {
    groupId: options.groupId,
    via: options.via,
    variantId: options.variantId,
  }).map((item): TrackQueueEntry => ({ id: options.newId(), kind: "track", ...item }));
}

/**
 * 作品まるごとでキューを組み、どこから鳴らすかを決める。既定の構成に始める行が無いとき
 * （続きから・トラック行が別の構成を指す）は、その行を含む構成で展開する。
 */
export function planWholeWork(
  work: Work,
  start: WholeWorkStart,
  options: { groupId: string; via: WholeVia; newId: () => EntryId },
): WholeWorkPlan | null {
  const resume = start.kind === "resume" ? work.resume : null;
  const startTrackId =
    start.kind === "track" ? start.trackId : start.kind === "resume" ? resume?.trackId : undefined;
  const startVariantId =
    startTrackId === undefined ? null : variantIdContaining(work, startTrackId);
  const resumeHolds = resume !== null && startVariantId === resume.variantId;
  if (start.kind === "track" && startVariantId === null) return null;
  // 既定の構成は expandWholeWork が選ぶ
  const variantId =
    start.kind === "track" || resumeHolds ? (startVariantId ?? undefined) : undefined;
  const entries = wholeWorkEntries(work, { ...options, variantId });
  const cursor =
    start.kind === "head" || (start.kind === "resume" && !resumeHolds)
      ? entries[0]
      : entries.find((entry) => entry.trackId === startTrackId);
  if (!cursor) return null;
  return {
    entries,
    cursorId: cursor.id,
    positionSec: resumeHolds ? resume.offsetSec : 0,
  };
}
