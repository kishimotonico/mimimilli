// smoke を実行する全 worktree・全セッションで 1 本ずつに直列化するロック。
// 仕組みは scripts/lib/portLock.mjs（固定ポートの bind。bind できたプロセスが所有者で、死ねば OS が解放する）。
import { acquirePortLock } from "../../../scripts/lib/portLock.mjs";

// OS の一時ポート範囲（Linux 32768〜、Windows 49152〜）の外で、portless（1355）・backlog（6420）と被らない値。
// 検証全体のロック（scripts/lib/verifyRecord.mjs の VERIFY_LOCK_PORT）は 23418 で、別の番号
export const SMOKE_LOCK_PORT = 23417;

export interface SmokeLockOptions {
  port?: number;
  host?: string;
  pollIntervalMs?: number;
  signal?: AbortSignal;
  log?: (message: string) => void;
}

/** ロックを取得し、解放関数を返す。他の smoke が走っている間は待つ。signal で待機を中断できる。 */
export function acquireSmokeLock(options: SmokeLockOptions = {}): Promise<() => Promise<void>> {
  const log = options.log ?? ((message) => console.log(message));
  return acquirePortLock({
    port: options.port ?? SMOKE_LOCK_PORT,
    host: options.host,
    pollIntervalMs: options.pollIntervalMs ?? 2_000,
    signal: options.signal,
    onWait: (port) =>
      log(
        `別の smoke が実行中です（ポート ${port}）。終了を待っています。長く続くなら持ち主を確認してください（Linux: ss -ltnp、Windows: netstat -ano）`,
      ),
  });
}
