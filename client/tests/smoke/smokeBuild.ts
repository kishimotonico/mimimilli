// smoke が配信する本番ビルド（client/dist-smoke）の作成。Vite は子プロセスで NODE_ENV=production を
// 明示して流す（globalSetup は Playwright の中で動くので、JS API の build() は process.env.NODE_ENV を書き換えてしまう）。
// 通常は毎回1回ビルドする。--ui と watch は、通常の smoke と出力先を分けて watch ビルドを常駐させる。
import type { ChildProcess } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { shutdown, spawnSupervised, waitForLog } from "./processSupport.ts";

const CLIENT_ROOT = fileURLToPath(new URL("../../", import.meta.url));
const STATIC_DIR_ENV = "SMOKE_STATIC_DIR";
const ONESHOT_OUT_DIR = "dist-smoke";
const SESSION_OUT_DIR = "dist-smoke-session";
const BUILD_LOG_TIMEOUT_MS = 180_000;
const BUILD_DONE = /built in /;
const WATCH_STOP_TIMEOUT_MS = 5_000;

/** worker が Bun に静的配信させるディレクトリ。globalSetup が設定する。 */
export function smokeStaticDir(): string {
  const dir = process.env[STATIC_DIR_ENV];
  if (!dir) throw new Error(`${STATIC_DIR_ENV} が未設定です（globalSetup がビルドを作ります）`);
  return dir;
}

function viteBin(): string {
  const require = createRequire(import.meta.url);
  return join(dirname(require.resolve("vite/package.json")), "bin", "vite.js");
}

function waitForSuccessfulExit(proc: ChildProcess, timeoutMs: number): Promise<void> {
  return new Promise((resolvePromise, reject) => {
    let output = "";
    const collect = (chunk: Buffer) => {
      output += chunk.toString();
    };
    proc.stdout?.on("data", collect);
    proc.stderr?.on("data", collect);
    const timer = setTimeout(
      () =>
        reject(new Error(`smoke のビルドが ${timeoutMs}ms 以内に終わりませんでした\n${output}`)),
      timeoutMs,
    );
    proc.once("exit", (code) => {
      clearTimeout(timer);
      if (code === 0) resolvePromise();
      else reject(new Error(`smoke のビルドが失敗しました (code ${code})\n${output}`));
    });
  });
}

function startVite(outDir: string, extraArgs: string[]) {
  const { FORCE_COLOR: _forceColor, ...baseEnv } = process.env;
  return spawnSupervised(
    process.execPath,
    [
      viteBin(),
      "build",
      "-c",
      "vite.smoke.config.ts",
      "--outDir",
      outDir,
      "--emptyOutDir",
      ...extraArgs,
    ],
    { cwd: CLIENT_ROOT, env: { ...baseEnv, NODE_ENV: "production", NO_COLOR: "1" } },
  );
}

/** 通常の smoke 用。ビルドが終わるまで待ち、成功しなければ出力付きで reject する。 */
export async function buildSmokeOnce(): Promise<void> {
  const proc = startVite(ONESHOT_OUT_DIR, []);
  try {
    await waitForSuccessfulExit(proc, BUILD_LOG_TIMEOUT_MS);
  } finally {
    await shutdown(proc, WATCH_STOP_TIMEOUT_MS);
  }
  process.env[STATIC_DIR_ENV] = join(CLIENT_ROOT, ONESHOT_OUT_DIR);
}

/** --ui と watch 用。最初のビルドが終わるまで待ち、止める関数を返す。以降は src の変更でビルドし直される。 */
export async function startSmokeWatch(): Promise<() => Promise<void>> {
  const proc = startVite(SESSION_OUT_DIR, ["--watch"]);
  try {
    await waitForLog(proc, BUILD_DONE, BUILD_LOG_TIMEOUT_MS);
  } catch (error) {
    await shutdown(proc, WATCH_STOP_TIMEOUT_MS);
    throw error;
  }
  process.env[STATIC_DIR_ENV] = join(CLIENT_ROOT, SESSION_OUT_DIR);
  return () => shutdown(proc, WATCH_STOP_TIMEOUT_MS);
}
