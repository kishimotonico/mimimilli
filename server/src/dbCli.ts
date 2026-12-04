import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolveDataPaths } from "./adapters/real/dataRoot.ts";
import { resolveDlsiteCacheConfig } from "./adapters/real/dlsiteCache.ts";

const USAGE = "usage: pnpm db <catalog|user|dlsite-cache> [sqlite3の引数...]";
const SQLITE3_INSTALL_HINT =
  "sqlite3 が見つかりません。Windows: winget install SQLite.SQLite / Linux: パッケージマネージャーで sqlite3 を入れてください";

const DB_NAMES = ["catalog", "user", "dlsite-cache"] as const;
type DbName = (typeof DB_NAMES)[number];

export interface DbCliResult {
  exitCode: number;
  stderr: string[];
}

export interface Sqlite3Outcome {
  exitCode: number | null;
  notFound: boolean;
}

export type Sqlite3Runner = (args: string[]) => Sqlite3Outcome;

/** シェルを通さず、標準入出力を引き継いで sqlite3 を起動する。 */
export const spawnSqlite3: Sqlite3Runner = (args) => {
  // 端末のCtrl+Cはプロセスグループ全体に届く。sqlite3 は処理を中断して続行するので、親は落ちずに待つ。
  const ignoreSigint = () => {};
  process.on("SIGINT", ignoreSigint);
  const result = spawnSync("sqlite3", args, { stdio: "inherit" });
  process.off("SIGINT", ignoreSigint);
  const notFound = (result.error as NodeJS.ErrnoException | undefined)?.code === "ENOENT";
  return { exitCode: result.status, notFound };
};

function isDbName(value: string | undefined): value is DbName {
  return DB_NAMES.some((name) => name === value);
}

function resolveDbPath(name: DbName, env: NodeJS.ProcessEnv): string {
  const paths = resolveDataPaths(env);
  if (name === "catalog") return paths.catalogDb;
  if (name === "user") return paths.userDb;
  return resolveDlsiteCacheConfig(paths.dlsiteCacheDb, env).path;
}

/** 残りの引数は sqlite3 へそのまま渡す。sqlite3 はファイル名の後ろのオプションも受け付ける。 */
export function runDbCli(
  argv: string[],
  env: NodeJS.ProcessEnv = process.env,
  deps: { runSqlite3: Sqlite3Runner; announce: (line: string) => void } = {
    runSqlite3: spawnSqlite3,
    announce: console.error,
  },
): DbCliResult {
  const [name, ...sqliteArgs] = argv;
  if (!isDbName(name)) return { exitCode: 1, stderr: [USAGE] };

  let path: string;
  try {
    path = resolveDbPath(name, env);
  } catch (error) {
    return { exitCode: 1, stderr: [error instanceof Error ? error.message : ""] };
  }
  const header = `${name}: ${path}`;
  if (!existsSync(path)) {
    return { exitCode: 1, stderr: [header, `DBファイルが存在しません: ${path}`] };
  }

  deps.announce(header);
  const outcome = deps.runSqlite3([path, ...sqliteArgs]);
  if (outcome.notFound) return { exitCode: 1, stderr: [SQLITE3_INSTALL_HINT] };
  return { exitCode: outcome.exitCode ?? 1, stderr: [] };
}

if (import.meta.main) {
  const result = runDbCli(Bun.argv.slice(2));
  for (const line of result.stderr) console.error(line);
  process.exit(result.exitCode);
}
