import { ApiRequestError } from "../../../shared/api/http";
import type { PlaybackEvent } from "./playbackMachine";
import { recordWrites, type RecordWrite } from "./recordPolicy";

/** 1件の送信を待つ上限 */
export const RECORD_SEND_TIMEOUT_MS = 10_000;
/** 失敗した書き込みを送り直すまでの間 */
export const RECORD_RETRY_DELAY_MS = 5_000;
/** 1件の書き込みを送る回数の上限。超えたら報告して捨てる */
export const RECORD_MAX_ATTEMPTS = 5;
/** drain が待つ上限。超えたら残りを持ったまま解決する */
export const RECORD_DRAIN_TIMEOUT_MS = 3_000;

export interface PlaybackRecorderDeps {
  /** 1件を server へ書き、キャッシュへ反映する。signal が中断されたら送信をやめる */
  write: (write: RecordWrite, signal: AbortSignal) => Promise<void>;
  /** ページを閉じる間際の書き込み。待てないので、送ることだけをする */
  writeOnPageHide: (write: RecordWrite) => void;
  /** 再試行の上限に達して捨てた書き込みを知らせる */
  reportError?: (error: unknown) => void;
  sendTimeoutMs?: number;
  retryDelayMs?: number;
  maxAttempts?: number;
  drainTimeoutMs?: number;
}

export interface PlaybackRecorder {
  record: (event: PlaybackEvent) => void;
  /** 未送信の書き込みがなくなるか、上限時間が過ぎると解決する。reject しない */
  drain: () => Promise<void>;
  /** 未送信の書き込みを全部 keepalive で送り、持っているものを手放す。続きからの出来事が出たかどうかによらない */
  flushOnPageHide: () => void;
  /** 未送信の書き込みを捨てる。root の再設定で、前の root の記録を送り続けないために呼ぶ */
  reset: () => void;
}

interface Pending {
  write: RecordWrite;
  attempts: number;
  sending: boolean;
}

interface WorkQueue {
  items: Pending[];
  running: boolean;
}

/** 送り直しても通らない応答。作品が消えた 404 など */
function isClientError(error: unknown): error is ApiRequestError {
  return error instanceof ApiRequestError && error.status >= 400 && error.status < 500;
}

function supersedesResume(item: Pending): boolean {
  return item.write.type === "resume" || item.write.type === "completed";
}

function reportFailure(error: unknown) {
  if (typeof globalThis.reportError === "function") globalThis.reportError(error);
  else console.error(error);
}

/**
 * 出来事から決めた記録を、作品ごとに未送信の書き込みを持って server へ送る。
 * 同じ作品の中は順に送る（聴了は server で続きからを消すので、聴了のあとに古い続きからが届かないようにする）。
 * 作品の間は順序に意味が無いので、互いを待たない。
 * 続きからは作品ごとに最新の1件へ上書きし、聴了と最後に再生は届くまで間を空けて送り直す。
 */
export function createPlaybackRecorder(deps: PlaybackRecorderDeps): PlaybackRecorder {
  const sendTimeoutMs = deps.sendTimeoutMs ?? RECORD_SEND_TIMEOUT_MS;
  const retryDelayMs = deps.retryDelayMs ?? RECORD_RETRY_DELAY_MS;
  const maxAttempts = deps.maxAttempts ?? RECORD_MAX_ATTEMPTS;
  const drainTimeoutMs = deps.drainTimeoutMs ?? RECORD_DRAIN_TIMEOUT_MS;
  const report = deps.reportError ?? reportFailure;
  const queues = new Map<string, WorkQueue>();
  const idleWaiters = new Set<() => void>();

  function notifyIfIdle() {
    if (queues.size > 0) return;
    for (const wake of idleWaiters) wake();
  }

  function enqueue(write: RecordWrite, start: boolean) {
    let queue = queues.get(write.workId);
    if (!queue) {
      queue = { items: [], running: false };
      queues.set(write.workId, queue);
    }
    // 送信中でない同じ種類の書き込みは、新しい方で置き換える。聴了は続きからも消す（server が聴了で消すため）
    const supersededType = write.type === "completed" ? "resume" : write.type;
    queue.items = queue.items.filter((item) => item.sending || item.write.type !== supersededType);
    queue.items.push({ write, attempts: 0, sending: false });
    if (start && !queue.running) void run(write.workId, queue);
  }

  async function send(write: RecordWrite): Promise<void> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new Error("記録の送信が時間内に終わりませんでした"));
      }, sendTimeoutMs);
    });
    try {
      await Promise.race([deps.write(write, controller.signal), timeout]);
    } finally {
      clearTimeout(timer);
    }
  }

  async function run(workId: string, queue: WorkQueue) {
    queue.running = true;
    while (queues.get(workId) === queue && queue.items.length > 0) {
      const head = queue.items[0]!;
      head.sending = true;
      head.attempts += 1;
      let failure: { error: unknown } | null = null;
      try {
        await send(head.write);
      } catch (error) {
        failure = { error };
      }
      head.sending = false;
      if (queues.get(workId) !== queue || queue.items[0] !== head) continue;
      if (failure === null) {
        queue.items.shift();
      } else if (isClientError(failure.error)) {
        queue.items.shift();
        if (failure.error.status !== 404 && failure.error.status !== 409) report(failure.error);
      } else if (head.write.type === "resume" && queue.items.slice(1).some(supersedesResume)) {
        queue.items.shift();
      } else if (head.attempts >= maxAttempts) {
        queue.items.shift();
        report(failure.error);
      } else {
        await new Promise<void>((resolve) => setTimeout(resolve, retryDelayMs));
      }
    }
    queue.running = false;
    if (queues.get(workId) === queue && queue.items.length === 0) queues.delete(workId);
    notifyIfIdle();
  }

  return {
    record(event) {
      for (const write of recordWrites(event)) {
        enqueue(write, !(write.type === "resume" && write.reason === "pagehide"));
      }
    },
    flushOnPageHide() {
      const all = [...queues.values()];
      queues.clear();
      for (const { items } of all) {
        const lastCompleted = items.map((item) => item.write.type).lastIndexOf("completed");
        items.forEach((item, index) => {
          if (item.write.type === "resume" && index < lastCompleted) return;
          deps.writeOnPageHide(item.write);
        });
      }
      notifyIfIdle();
    },
    reset() {
      queues.clear();
      notifyIfIdle();
    },
    drain() {
      if (queues.size === 0) return Promise.resolve();
      return new Promise<void>((resolve) => {
        const done = () => {
          clearTimeout(timer);
          idleWaiters.delete(done);
          resolve();
        };
        const timer = setTimeout(done, drainTimeoutMs);
        idleWaiters.add(done);
      });
    },
  };
}
