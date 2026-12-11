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
  /** 出来事の時刻に使う時計（ミリ秒） */
  now?: () => number;
  sendTimeoutMs?: number;
  retryDelayMs?: number;
  maxAttempts?: number;
  drainTimeoutMs?: number;
}

export interface PlaybackRecorder {
  record: (event: PlaybackEvent) => void;
  /** 未送信の書き込みがなくなるか、上限時間が過ぎると解決する。reject しない */
  drain: () => Promise<void>;
  /** ページを閉じるときに呼ぶ。送信中のものを止め、持っている書き込みを全部 keepalive で送って手放す */
  flushOnPageHide: () => void;
  /** 送信中の書き込みを止め、未送信を捨てる。root の再設定で、前の root の記録を送り続けないために呼ぶ */
  reset: () => void;
}

interface Pending {
  write: RecordWrite;
  attempts: number;
  /** 送信中の書き込みを止める。送信中でなければ null */
  inFlight: AbortController | null;
}

/** 送り直しても通らない応答。作品が消えた 404 など */
function isClientError(error: unknown): error is ApiRequestError {
  return error instanceof ApiRequestError && error.status >= 400 && error.status < 500;
}

function reportFailure(error: unknown) {
  if (typeof globalThis.reportError === "function") globalThis.reportError(error);
  else console.error(error);
}

/**
 * 出来事から決めた記録に時刻を付けて server へ送る。server が時刻で新旧を決めるので、書き込みは互いを待たず、
 * 二重に送っても順が入れ替わってもよい。送信中でない古い書き込みは、同じ作品・種類の新しいものが来たら捨てる。
 * 失敗した書き込みは間を空けて送り直し、上限の回数で報告して捨てる。
 */
export function createPlaybackRecorder(deps: PlaybackRecorderDeps): PlaybackRecorder {
  const sendTimeoutMs = deps.sendTimeoutMs ?? RECORD_SEND_TIMEOUT_MS;
  const retryDelayMs = deps.retryDelayMs ?? RECORD_RETRY_DELAY_MS;
  const maxAttempts = deps.maxAttempts ?? RECORD_MAX_ATTEMPTS;
  const drainTimeoutMs = deps.drainTimeoutMs ?? RECORD_DRAIN_TIMEOUT_MS;
  const report = deps.reportError ?? reportFailure;
  const now = deps.now ?? Date.now;
  const pending = new Set<Pending>();
  const idleWaiters = new Set<() => void>();
  let lastAt = 0;

  /** 同じ端末の出来事の順を時刻に残すため、前の出来事より必ず後にする */
  function nextAt(): string {
    lastAt = Math.max(now(), lastAt + 1);
    return new Date(lastAt).toISOString();
  }

  function notifyIfIdle() {
    if (pending.size > 0) return;
    for (const wake of idleWaiters) wake();
  }

  function enqueue(write: RecordWrite) {
    for (const item of pending) {
      const { workId, type } = item.write;
      if (item.inFlight === null && workId === write.workId && type === write.type) {
        pending.delete(item);
      }
    }
    const item: Pending = { write, attempts: 0, inFlight: null };
    pending.add(item);
    void run(item);
  }

  async function send(item: Pending): Promise<Apply | void> {
    const controller = new AbortController();
    item.inFlight = controller;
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
      return await Promise.race([deps.write(item.write, controller.signal), stopped]);
    } finally {
      clearTimeout(timer);
      item.inFlight = null;
    }
  }

  /** 持っている書き込みを手放し、送信中のものを止める */
  function release(): Pending[] {
    const all = [...pending];
    pending.clear();
    for (const item of all) item.inFlight?.abort();
    return all;
  }

  async function run(item: Pending) {
    while (pending.has(item)) {
      item.attempts += 1;
      let outcome: { ok: true; apply: Apply | void } | { ok: false; error: unknown };
      try {
        outcome = { ok: true, apply: await send(item) };
      } catch (error) {
        outcome = { ok: false, error };
      }
      if (!pending.has(item)) break;
      if (outcome.ok) {
        pending.delete(item);
        try {
          await outcome.apply?.();
        } catch (error) {
          report(error);
        }
        break;
      }
      const { error } = outcome;
      if (isClientError(error)) {
        pending.delete(item);
        if (error.status !== 404 && error.status !== 409) report(error);
      } else if (item.attempts >= maxAttempts) {
        pending.delete(item);
        report(error);
      } else {
        await new Promise<void>((resolve) => setTimeout(resolve, retryDelayMs));
      }
    }
    notifyIfIdle();
  }

  return {
    record(event) {
      const writes = recordWrites(event, nextAt());
      for (const write of writes) enqueue(write);
    },
    flushOnPageHide() {
      for (const { write } of release()) {
        try {
          deps.writeOnPageHide(write);
        } catch (error) {
          report(error);
        }
      }
      notifyIfIdle();
    },
    reset() {
      release();
      notifyIfIdle();
    },
    drain() {
      if (pending.size === 0) return Promise.resolve();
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
