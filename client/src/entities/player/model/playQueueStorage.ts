import { z } from "zod";
import { workspacePathSchema } from "@mimimilli/shared";
import type { PlaybackService } from "./playbackService";
import { statusOf } from "./playbackState";
import type { Queue, QueueEntry } from "./queue";

export const PLAY_QUEUE_LIST_KEY = "mimimilli:playQueueList";
export const PLAY_QUEUE_POSITION_KEY = "mimimilli:playQueuePosition";

const LIST_VERSION = 2;
export const POSITION_WRITE_INTERVAL_MS = 5000;

const entrySchema = z.discriminatedUnion("kind", [
  z.object({
    id: z.string(),
    kind: z.literal("track"),
    workId: z.string(),
    trackId: z.string(),
    whole: z
      .object({
        groupId: z.string(),
        final: z.boolean(),
        startedFrom: z.enum(["head", "resume", "track"]),
      })
      .nullable(),
    label: z.object({
      title: z.string(),
      workTitle: z.string(),
      number: z.number().int().positive(),
      durationSec: z.number().finite().positive().nullable(),
      coverVersion: z.string().nullable(),
    }),
  }),
  z.object({
    id: z.string(),
    kind: z.literal("file"),
    path: workspacePathSchema,
    label: z.object({ title: z.string() }),
  }),
]) satisfies z.ZodType<QueueEntry>;

const listSchema = z.object({
  version: z.literal(LIST_VERSION),
  entries: z.array(entrySchema),
  repeat: z.enum(["off", "track", "queue"]),
});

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
  if (!list.success || !position.success || list.data.entries.length === 0) {
    clearPlayQueue(storage);
    return null;
  }
  const { entries, repeat } = list.data;
  return {
    queue: { entries, cursorId: position.data.cursorId, repeat },
    positionSec: position.data.positionSec,
  };
}

export function clearPlayQueue(storage: PlayQueueStorage = sessionStorage): void {
  storage.removeItem(PLAY_QUEUE_LIST_KEY);
  storage.removeItem(PLAY_QUEUE_POSITION_KEY);
}

export function savePlayQueueList(queue: Queue, storage: PlayQueueStorage = sessionStorage): void {
  storage.setItem(
    PLAY_QUEUE_LIST_KEY,
    JSON.stringify({ version: LIST_VERSION, entries: queue.entries, repeat: queue.repeat }),
  );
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
  storage.setItem(PLAY_QUEUE_POSITION_KEY, JSON.stringify({ cursorId, positionSec, savedAt: now }));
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
