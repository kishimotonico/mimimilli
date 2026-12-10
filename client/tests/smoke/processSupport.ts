// smoke の起動・停止まわりの補助。Playwright に依存しないので単体テストできる。
import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const IS_WINDOWS = process.platform === "win32";
const SUPERVISE_SCRIPT = fileURLToPath(new URL("./superviseProcess.mjs", import.meta.url));
const POLL_INTERVAL_MS = 50;
// SIGKILL 後にグループが消えるのを待つ上限
const FORCE_KILL_WAIT_MS = 2_000;

export function sleep(ms: number): Promise<void> {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
}

// spawnしたコマンド（bun等）は監督プロセス越しの子プロセスを持つため、
// 監督のPIDだけをkillしても実体が残り、次回起動時のポート衝突を招く。
// POSIX では detached: true でspawnし、プロセスグループごと（-pid）シグナルを送って確実に止める。
// グループはプロセスグループ先頭（監督プロセス）が先に終了しても、残りのメンバーが居る間は残る。
function signalGroup(proc: ChildProcess, signal: NodeJS.Signals): void {
  if (proc.pid === undefined) return;
  try {
    process.kill(-proc.pid, signal);
  } catch {
    // グループが既に消えている場合は何もしない
  }
}

export function isGroupAlive(proc: ChildProcess): boolean {
  if (proc.pid === undefined) return false;
  try {
    process.kill(-proc.pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

// プロセスグループは POSIX だけなので、Windows では taskkill /T でプロセスツリーごと止める。
async function shutdownWindows(proc: ChildProcess): Promise<void> {
  if (proc.pid === undefined || proc.exitCode !== null || proc.signalCode !== null) return;
  spawnSync("taskkill", ["/pid", String(proc.pid), "/T", "/F"], { stdio: "ignore" });
}

/** 監督プロセス（superviseProcess.mjs）経由でspawnし、親が死んだ場合も子が残らないようにする。 */
export function spawnSupervised(
  command: string,
  args: string[],
  options: { cwd?: string; env?: NodeJS.ProcessEnv } = {},
): ChildProcess {
  return spawn(process.execPath, [SUPERVISE_SCRIPT, command, ...args], {
    ...options,
    stdio: ["pipe", "pipe", "pipe"],
    detached: true,
  });
}

/** stdout が pattern に一致するまで待つ。timeoutMs を超える・先に終了すると、stderr 付きで reject する。 */
export function waitForLog(
  proc: ChildProcess,
  pattern: RegExp,
  timeoutMs: number,
): Promise<RegExpMatchArray> {
  return new Promise((resolvePromise, reject) => {
    let stderrOutput = "";
    let stdoutOutput = "";
    const onStderr = (chunk: Buffer) => {
      stderrOutput += chunk.toString();
    };
    proc.stderr?.on("data", onStderr);

    const timer = setTimeout(() => {
      cleanup();
      reject(
        new Error(
          `起動ログ ${pattern} が見つからないままタイムアウトしました（ログ文言を変更していないか確認）\n${stdoutOutput}${stderrOutput}`,
        ),
      );
    }, timeoutMs);
    const onData = (chunk: Buffer) => {
      stdoutOutput += chunk.toString();
      const match = pattern.exec(stdoutOutput);
      if (match) {
        cleanup();
        resolvePromise(match);
      }
    };
    const onExit = (code: number | null) => {
      cleanup();
      reject(
        new Error(
          `起動ログを待つ前にプロセスが終了しました (code ${code})\n${stdoutOutput}${stderrOutput}`,
        ),
      );
    };
    function cleanup() {
      clearTimeout(timer);
      proc.stdout?.off("data", onData);
      proc.stderr?.off("data", onStderr);
      proc.off("exit", onExit);
    }
    proc.stdout?.on("data", onData);
    proc.once("exit", onExit);
  });
}

/** 監督プロセスが先に終了していても、残っているグループへ停止通知し、
 *  timeoutMs 待っても残れば SIGKILL する。グループが消えるか上限に達したら戻る。 */
export async function shutdown(proc: ChildProcess, timeoutMs: number): Promise<void> {
  if (IS_WINDOWS) return shutdownWindows(proc);
  signalGroup(proc, "SIGTERM");
  const startedAt = Date.now();
  let forced = false;
  while (isGroupAlive(proc)) {
    const elapsed = Date.now() - startedAt;
    if (!forced && elapsed >= timeoutMs) {
      signalGroup(proc, "SIGKILL");
      forced = true;
    }
    if (forced && elapsed >= timeoutMs + FORCE_KILL_WAIT_MS) return;
    await sleep(POLL_INTERVAL_MS);
  }
}
