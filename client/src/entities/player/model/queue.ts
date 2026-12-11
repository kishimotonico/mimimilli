import type { ExpansionTrack, FoundWorkExpansion, WorkspacePath } from "@mimimilli/shared";

export type EntryId = string;
export type RepeatMode = "off" | "track" | "queue";

/** どう始めたまとまりか。track は先頭以外のトラックから始めた */
export type WholeStart = "head" | "resume" | "track";

/** 作品まるごとで入った項目の印。入れた時点で決まり、あとから変えない */
export interface WholeMark {
  /** 作品まるごとで1回入れるたびに振る */
  groupId: string;
  /** 展開した時点で、その構成の最後のトラックだったか */
  final: boolean;
  startedFrom: WholeStart;
  /** 入れた構成が、作品の既定の構成だったか。既定でなければ、作品まるごとの参照では同じ中身を再現できない */
  isDefaultVariant: boolean;
}

/** キューの一覧を詳細なしで描くための控え */
export interface TrackLabel {
  title: string;
  workTitle: string;
  number: number;
  durationSec: number | null;
  coverVersion: string | null;
}

function trackLabel(expansion: FoundWorkExpansion, track: ExpansionTrack): TrackLabel {
  return {
    title: track.title,
    workTitle: expansion.title,
    number: track.number,
    durationSec: track.durationSec,
    coverVersion: expansion.coverVersion,
  };
}

export interface TrackQueueEntry {
  id: EntryId;
  kind: "track";
  workId: string;
  trackId: string;
  /** null は単独で入ったトラック */
  whole: WholeMark | null;
  /** 入れた時点の事実。一覧は準備の結果・詳細キャッシュに無いものをこれで描く */
  label: TrackLabel;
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

/** beforeId の直前へ入れる。beforeId が列に無ければ末尾 */
export function insertBefore(queue: Queue, added: readonly QueueEntry[], beforeId: EntryId): Queue {
  if (added.length === 0) return queue;
  const at = indexOf(queue, beforeId);
  if (at < 0) return appendEntries(queue, added);
  return withEntries(queue, [...queue.entries.slice(0, at), ...added, ...queue.entries.slice(at)]);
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
  /** 一覧の識別子。先頭の項目 ID */
  id: EntryId;
  /**
   * 見出しの開閉を覚える鍵。まとまりに作品まるごとの項目があれば、その最初の項目の groupId
   * （割り込みで分かれた同じ groupId の見出しは一緒に畳む）。無ければ先頭の項目 ID
   */
  collapseKey: string;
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

function collapseKeyOf(members: readonly QueueEntry[]): string {
  for (const entry of members) {
    if (entry.kind === "track" && entry.whole) return `whole:${entry.whole.groupId}`;
  }
  return `entry:${members[0]!.id}`;
}

/** 一覧の見出しの単位。同じ作品のトラック（または同じフォルダーのファイル）が続くところを1つにまとめる */
export function headingRuns(entries: readonly QueueEntry[]): HeadingRun[] {
  const groups: { workId: string | null; folder: string | null; members: QueueEntry[] }[] = [];
  for (const entry of entries) {
    const workId = entry.kind === "track" ? entry.workId : null;
    const folder = entry.kind === "file" ? folderOf(entry.path) : null;
    const last = groups[groups.length - 1];
    if (last && last.workId === workId && last.folder === folder) last.members.push(entry);
    else groups.push({ workId, folder, members: [entry] });
  }
  return groups.map(({ workId, folder, members }) => ({
    id: members[0]!.id,
    collapseKey: collapseKeyOf(members),
    workId,
    folder,
    entryIds: members.map((entry) => entry.id),
  }));
}

/** キューにあるまとまりの鍵だけを残す */
export function pruneHeadingKeys(
  keys: ReadonlySet<string>,
  entries: readonly QueueEntry[],
): ReadonlySet<string> {
  if (keys.size === 0) return keys;
  const live = new Set(headingRuns(entries).map((run) => run.collapseKey));
  const kept = new Set([...keys].filter((key) => live.has(key)));
  return kept.size === keys.size ? keys : kept;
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

export function fileEntries(
  files: readonly { path: WorkspacePath; title: string }[],
  newId: () => EntryId,
): FileQueueEntry[] {
  return files.map((file) => ({
    id: newId(),
    kind: "file",
    path: file.path,
    label: { title: file.title },
  }));
}

/** 単独のトラックの項目。展開の結果にそのトラックが無ければ null */
export function singleTrackEntry(
  expansion: FoundWorkExpansion,
  trackId: string,
  newId: () => EntryId,
): TrackQueueEntry | null {
  const track = expansion.tracks.find((candidate) => candidate.id === trackId);
  if (!track) return null;
  return {
    id: newId(),
    kind: "track",
    workId: expansion.workId,
    trackId,
    whole: null,
    label: trackLabel(expansion, track),
  };
}

/** 作品まるごとをどこから始めるか */
export type WorkStart = { kind: "head" } | { kind: "resume" } | { kind: "track"; trackId: string };

export interface WholeWorkPlan {
  entries: TrackQueueEntry[];
  /** 始める項目。始め方に当たる行が無ければ先頭 */
  cursorId: EntryId | null;
  /** トラック相対の開始位置 */
  positionSec: number;
}

/** 作品まるごとの項目の列と、始め方に当たる項目。続きからは、展開した構成に続きからの行があるときだけ効く */
export function planWholeWork(
  expansion: FoundWorkExpansion,
  start: WorkStart,
  options: { groupId: string; newId: () => EntryId },
): WholeWorkPlan {
  const { resume } = expansion;
  const resumeIndex =
    start.kind === "resume" && resume !== null && resume.variantId === expansion.variantId
      ? expansion.tracks.findIndex((track) => track.id === resume.trackId)
      : -1;
  const trackIndex =
    start.kind === "track" ? expansion.tracks.findIndex((track) => track.id === start.trackId) : -1;
  const startIndex = Math.max(resumeIndex, trackIndex, 0);
  const startedFrom = resumeIndex >= 0 ? "resume" : trackIndex > 0 ? "track" : "head";
  const lastIndex = expansion.tracks.length - 1;
  const entries = expansion.tracks.map(
    (track, index): TrackQueueEntry => ({
      id: options.newId(),
      kind: "track",
      workId: expansion.workId,
      trackId: track.id,
      whole: {
        groupId: options.groupId,
        final: index === lastIndex,
        startedFrom,
        isDefaultVariant: expansion.isDefaultVariant,
      },
      label: trackLabel(expansion, track),
    }),
  );
  return {
    entries,
    cursorId: entries[startIndex]?.id ?? null,
    positionSec: resumeIndex >= 0 ? resume!.offsetSec : 0,
  };
}
