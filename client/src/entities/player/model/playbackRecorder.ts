import { ApiRequestError } from "../../../shared/api/http";
import type { PlaybackEvent } from "./playbackIO";
import { recordWrites, type RecordWrite } from "./recordPolicy";

/** 1件の送信を待つ上限 */
export const RECORD_SEND_TIMEOUT_MS = 10_000;
/** 失敗した書き込みを送り直すまでの間 */
export const RECORD_RETRY_DELAY_MS = 5_000;
/** 1件の書き込みを送る回数の上限。超えたら報告して捨てる */
export const RECORD_MAX_ATTEMPTS = 5;
/** drain が待つ上限。超えたら残りを持ったまま解決する */
export const RECORD_DRAIN_TIMEOUT_MS = 3_000;

/** 書き込みが成功したあとのキャッシュへの反映。待たれ、失敗は報告される */
export type Apply = () => void | Promise<unknown>;

export interface PlaybackRecorderDeps {
  /**
   * 1件を server へ書く。signal が中断されたら送信をやめる。成功のあとのキャッシュへの反映を返すと、
   * 記録係はその書き込みをまだ持っているときだけ呼ぶ
   */
  write: (write: RecordWrite, signal: AbortSignal) => Promise<Apply | void>;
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
  /**
   * ページを閉じるときの入口。checkpoint（閉じる間際の続きからを出させる）の間に届いた書き込みは送り始めずに積み、
   * 送信中のものを止めてから、持っている書き込みを全部 keepalive で送って手放す
   */
  flushOnPageHide: (checkpoint: () => void) => void;
  /** 送信中の書き込みを止め、未送信を捨てる。root の再設定で、前の root の記録を送り続けないために呼ぶ */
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
  /** 送信中の書き込みを止める */
  inFlight: AbortController | null;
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
 * 続きからは作品ごとに最新の1件へ上書きし、聴了と最後に再生は間を空けて送り直し、上限の回数で報告して捨てる。
 */
export function createPlaybackRecorder(deps: PlaybackRecorderDeps): PlaybackRecorder {
  const sendTimeoutMs = deps.sendTimeoutMs ?? RECORD_SEND_TIMEOUT_MS;
  const retryDelayMs = deps.retryDelayMs ?? RECORD_RETRY_DELAY_MS;
  const maxAttempts = deps.maxAttempts ?? RECORD_MAX_ATTEMPTS;
  const drainTimeoutMs = deps.drainTimeoutMs ?? RECORD_DRAIN_TIMEOUT_MS;
  const report = deps.reportError ?? reportFailure;
  const queues = new Map<string, WorkQueue>();
  const idleWaiters = new Set<() => void>();
  /** flushOnPageHide の checkpoint の間。届いた書き込みは keepalive で送るので、ここでは送り始めない */
  let closing = false;

  function notifyIfIdle() {
    if (queues.size > 0) return;
    for (const wake of idleWaiters) wake();
  }

  function enqueue(write: RecordWrite) {
    let queue = queues.get(write.workId);
    if (!queue) {
      queue = { items: [], running: false, inFlight: null };
      queues.set(write.workId, queue);
    }
    // 送信中でない同じ種類の書き込みは、新しい方で置き換える。聴了は続きからも消す（server が聴了で消すため）
    const supersededType = write.type === "completed" ? "resume" : write.type;
    queue.items = queue.items.filter((item) => item.sending || item.write.type !== supersededType);
    queue.items.push({ write, attempts: 0, sending: false });
    if (!closing && !queue.running) void run(write.workId, queue);
  }

  async function send(write: RecordWrite, queue: WorkQueue): Promise<Apply | void> {
    const controller = new AbortController();
    queue.inFlight = controller;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stopped = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort(new Error("記録の送信が時間内に終わりませんでした"));
      }, sendTimeoutMs);
      controller.signal.addEventListener("abort", () => reject(controller.signal.reason), {
        once: true,
      });
    });
    try {
      return await Promise.race([deps.write(write, controller.signal), stopped]);
    } finally {
      clearTimeout(timer);
      if (queue.inFlight === controller) queue.inFlight = null;
    }
  }

  /** 持っている作品の列を手放し、送信中の書き込みを止める */
  function release(): WorkQueue[] {
    const all = [...queues.values()];
    queues.clear();
    for (const queue of all) queue.inFlight?.abort();
    return all;
  }

  async function run(workId: string, queue: WorkQueue) {
    queue.running = true;
    while (queues.get(workId) === queue && queue.items.length > 0) {
      const head = queue.items[0]!;
      head.sending = true;
      head.attempts += 1;
      let outcome: { ok: true; apply: Apply | void } | { ok: false; error: unknown };
      try {
        outcome = { ok: true, apply: await send(head.write, queue) };
      } catch (error) {
        outcome = { ok: false, error };
      }
      head.sending = false;
      if (queues.get(workId) !== queue || queue.items[0] !== head) continue;
      if (outcome.ok) {
        queue.items.shift();
        try {
          await outcome.apply?.();
        } catch (error) {
          report(error);
        }
        continue;
      }
      const failure = outcome;
      if (isClientError(failure.error)) {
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
      for (const write of recordWrites(event)) enqueue(write);
    },
    flushOnPageHide(checkpoint) {
      closing = true;
      try {
        checkpoint();
      } catch (error) {
        report(error);
      } finally {
        closing = false;
      }
      for (const { items } of release()) {
        const lastCompleted = items.map((item) => item.write.type).lastIndexOf("completed");
        items.forEach((item, index) => {
          if (item.write.type === "resume" && index < lastCompleted) return;
          try {
            deps.writeOnPageHide(item.write);
          } catch (error) {
            report(error);
          }
        });
      }
      notifyIfIdle();
    },
    reset() {
      release();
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
