import { z } from "zod";
import { workspacePathSchema } from "@mimimilli/shared";
import type { PlaybackService } from "./playbackService";
import { statusOf } from "./playbackState";
import type { Queue, QueueEntry } from "./queue";

export const PLAY_QUEUE_LIST_KEY = "mimimilli:playQueueList";
export const PLAY_QUEUE_POSITION_KEY = "mimimilli:playQueuePosition";

const LIST_VERSION = 4;
export const POSITION_WRITE_INTERVAL_MS = 5000;

const index = z.number().int().min(0);

/** 保存の形は作品の事実・まとまりの事実・行の3つ。行は作品とまとまりを番号で指す */
const storedWorkSchema = z.object({
  workId: z.string(),
  workTitle: z.string(),
  coverVersion: z.string().nullable(),
});
const storedGroupSchema = z.object({
  groupId: z.string(),
  startedFrom: z.enum(["head", "resume", "track"]),
  isDefaultVariant: z.boolean(),
});
const storedRowSchema = z.discriminatedUnion("kind", [
  z.object({
    id: z.string(),
    kind: z.literal("track"),
    trackId: z.string(),
    work: index,
    group: index.nullable(),
    final: z.boolean(),
    title: z.string(),
    number: z.number().int().positive(),
    durationSec: z.number().finite().positive().nullable(),
  }),
  z.object({
    id: z.string(),
    kind: z.literal("file"),
    path: workspacePathSchema,
    title: z.string(),
  }),
]);

const listSchema = z.object({
  version: z.literal(LIST_VERSION),
  works: z.array(storedWorkSchema),
  groups: z.array(storedGroupSchema),
  rows: z.array(storedRowSchema),
  repeat: z.enum(["off", "track", "queue"]),
});

type StoredList = z.infer<typeof listSchema>;

function internIndex<T>(pool: T[], lookup: Map<string, number>, key: string, value: T): number {
  let found = lookup.get(key);
  if (found === undefined) {
    found = pool.length;
    pool.push(value);
    lookup.set(key, found);
  }
  return found;
}

export function encodeQueueList(
  entries: readonly QueueEntry[],
  repeat: Queue["repeat"],
): StoredList {
  const works: StoredList["works"] = [];
  const groups: StoredList["groups"] = [];
  const workIndex = new Map<string, number>();
  const groupIndex = new Map<string, number>();
  const rows = entries.map((entry): StoredList["rows"][number] => {
    if (entry.kind === "file") {
      return { id: entry.id, kind: "file", path: entry.path, title: entry.label.title };
    }
    const { label, whole } = entry;
    const work = internIndex(
      works,
      workIndex,
      JSON.stringify([entry.workId, label.workTitle, label.coverVersion]),
      { workId: entry.workId, workTitle: label.workTitle, coverVersion: label.coverVersion },
    );
    const group =
      whole === null
        ? null
        : internIndex(
            groups,
            groupIndex,
            JSON.stringify([whole.groupId, whole.startedFrom, whole.isDefaultVariant]),
            {
              groupId: whole.groupId,
              startedFrom: whole.startedFrom,
              isDefaultVariant: whole.isDefaultVariant,
            },
          );
    return {
      id: entry.id,
      kind: "track",
      trackId: entry.trackId,
      work,
      group,
      final: whole?.final ?? false,
      title: label.title,
      number: label.number,
      durationSec: label.durationSec,
    };
  });
  return { version: LIST_VERSION, works, groups, rows, repeat };
}

/** 行が指す作品・まとまりが無ければ null */
export function decodeQueueList(stored: StoredList): QueueEntry[] | null {
  const entries: QueueEntry[] = [];
  for (const row of stored.rows) {
    if (row.kind === "file") {
      entries.push({ id: row.id, kind: "file", path: row.path, label: { title: row.title } });
      continue;
    }
    const work = stored.works[row.work];
    const group = row.group === null ? null : stored.groups[row.group];
    if (work === undefined || group === undefined) return null;
    entries.push({
      id: row.id,
      kind: "track",
      workId: work.workId,
      trackId: row.trackId,
      whole:
        group === null
          ? null
          : {
              groupId: group.groupId,
              final: row.final,
              startedFrom: group.startedFrom,
              isDefaultVariant: group.isDefaultVariant,
            },
      label: {
        title: row.title,
        workTitle: work.workTitle,
        number: row.number,
        durationSec: row.durationSec,
        coverVersion: work.coverVersion,
      },
    });
  }
  return entries;
}

const positionSchema = z.object({
  cursorId: z.string(),
  positionSec: z.number().finite().min(0),
  savedAt: z.number().finite(),
});

export type PlayQueueStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export interface RestoredQueue {
  queue: Queue;
  positionSec: number;
}

function readJson(storage: PlayQueueStorage, key: string): unknown {
  const raw = storage.getItem(key);
  if (raw === null) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

/** 形が合わなければ両キーを捨てて null。列が空でも null */
export function loadPlayQueue(storage: PlayQueueStorage = sessionStorage): RestoredQueue | null {
  const list = listSchema.safeParse(readJson(storage, PLAY_QUEUE_LIST_KEY));
  const position = positionSchema.safeParse(readJson(storage, PLAY_QUEUE_POSITION_KEY));
  const entries = list.success ? decodeQueueList(list.data) : null;
  if (!list.success || entries === null || !position.success || entries.length === 0) {
    clearPlayQueue(storage);
    return null;
  }
  return {
    queue: { entries, cursorId: position.data.cursorId, repeat: list.data.repeat },
    positionSec: position.data.positionSec,
  };
}

export function clearPlayQueue(storage: PlayQueueStorage = sessionStorage): void {
  storage.removeItem(PLAY_QUEUE_LIST_KEY);
  storage.removeItem(PLAY_QUEUE_POSITION_KEY);
}

let quotaReported = false;

function reportWriteFailure(error: unknown): void {
  const quota = error instanceof DOMException && error.name === "QuotaExceededError";
  if (quota) {
    if (quotaReported) return;
    quotaReported = true;
  }
  globalThis.reportError(error);
}

/** 列の書き込みに失敗したら（容量超過など）、古い列と新しい位置が食い違わないよう両キーを消す */
export function savePlayQueueList(queue: Queue, storage: PlayQueueStorage = sessionStorage): void {
  try {
    storage.setItem(
      PLAY_QUEUE_LIST_KEY,
      JSON.stringify(encodeQueueList(queue.entries, queue.repeat)),
    );
  } catch (error) {
    clearPlayQueue(storage);
    reportWriteFailure(error);
  }
}

export function savePlayQueuePosition(
  cursorId: string | null,
  positionSec: number,
  now: number,
  storage: PlayQueueStorage = sessionStorage,
): void {
  if (cursorId === null) {
    storage.removeItem(PLAY_QUEUE_POSITION_KEY);
    return;
  }
  try {
    storage.setItem(
      PLAY_QUEUE_POSITION_KEY,
      JSON.stringify({ cursorId, positionSec, savedAt: now }),
    );
  } catch (error) {
    storage.removeItem(PLAY_QUEUE_POSITION_KEY);
    reportWriteFailure(error);
  }
}

/**
 * 列とリピートは変わったときだけ書く。現在位置は、項目の移動・再生の停止・一時停止中の変更・
 * 続きからの checkpoint（pagehide を含む）で即座に書き、再生中の秒は間引く
 */
export function persistPlayQueueOnChange(
  service: PlaybackService,
  storage: PlayQueueStorage = sessionStorage,
  now: () => number = Date.now,
): () => void {
  let lastWrittenAt = Number.NEGATIVE_INFINITY;
  let timer: ReturnType<typeof setTimeout> | null = null;

  function writePosition() {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    const { queue, positionSec, phase } = service.getState();
    lastWrittenAt = now();
    savePlayQueuePosition(
      queue.cursorId,
      statusOf(phase) === "ended" ? 0 : positionSec,
      lastWrittenAt,
      storage,
    );
  }

  const unsubscribeState = service.subscribe((state, previous) => {
    if (state.queue.entries.length === 0) {
      if (previous.queue.entries.length > 0) {
        if (timer !== null) clearTimeout(timer);
        timer = null;
        clearPlayQueue(storage);
      }
      return;
    }
    if (
      state.queue.entries !== previous.queue.entries ||
      state.queue.repeat !== previous.queue.repeat
    ) {
      savePlayQueueList(state.queue, storage);
    }
    const moved = state.queue.cursorId !== previous.queue.cursorId;
    const playing = state.phase.kind === "playing";
    const stoppedPlaying = previous.phase.kind === "playing" && !playing;
    if (moved || stoppedPlaying) return writePosition();
    if (state.positionSec === previous.positionSec) return;
    if (!playing) return writePosition();
    const wait = POSITION_WRITE_INTERVAL_MS - (now() - lastWrittenAt);
    if (wait <= 0) return writePosition();
    timer ??= setTimeout(writePosition, wait);
  });
  const unsubscribeEvents = service.subscribeEvents((event) => {
    if (event.type === "checkpoint" && event.reason !== "interval") writePosition();
  });
  return () => {
    unsubscribeState();
    unsubscribeEvents();
    if (timer !== null) clearTimeout(timer);
  };
}
