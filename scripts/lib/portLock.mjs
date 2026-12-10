// 固定ポートの bind によるプロセス間ロック。bind できたプロセスが所有者で、死ねば OS が解放する。
// bind だけで接続はしない（ADR-0020）。Windows でも動く。smoke のロックと検証のロックが共通で使う。
import { createServer } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";

const LOCK_HOST = "127.0.0.1";

/** 取得できれば保持中の server、使用中なら null。それ以外のエラーは投げる。 */
function tryListen(host, port) {
  return new Promise((resolve, reject) => {
    const server = createServer((socket) => socket.destroy());
    server.once("error", (error) => {
      if (error.code === "EADDRINUSE") resolve(null);
      else reject(error);
    });
    server.listen(port, host, () => {
      server.unref();
      resolve(server);
    });
  });
}

/** ロックを取得し、解放関数を返す。使用中の間は待つ。signal で待機を中断できる。 */
export async function acquirePortLock({
  port,
  host = LOCK_HOST,
  pollIntervalMs = 1_000,
  signal,
  onWait,
}) {
  let announced = false;
  for (;;) {
    signal?.throwIfAborted();
    const server = await tryListen(host, port);
    if (server) {
      return () => new Promise((resolve) => server.close(() => resolve()));
    }
    if (!announced) {
      announced = true;
      onWait?.(port);
    }
    await sleep(pollIntervalMs, undefined, { signal });
  }
}
