import { Database, type Statement } from "bun:sqlite";
import { existsSync } from "node:fs";
import { errorMessage } from "@mimimilli/shared";
import { resolveDataPaths } from "./adapters/real/dataRoot.ts";
import { resolveDlsiteCacheConfig } from "./adapters/real/dlsiteCache.ts";
import { applySqliteBusyTimeout } from "./adapters/real/sqliteConnection.ts";

const USAGE = 'usage: pnpm db <catalog|user|dlsite-cache> [--write] "<SQL>"';

const DB_NAMES = ["catalog", "user", "dlsite-cache"] as const;
type DbName = (typeof DB_NAMES)[number];

export interface DbCliResult {
  exitCode: number;
  stdout: string[];
  stderr: string[];
}

function fail(...stderr: string[]): DbCliResult {
  return { exitCode: 1, stdout: [], stderr };
}

function isDbName(value: string | undefined): value is DbName {
  return DB_NAMES.some((name) => name === value);
}

function resolveDbPath(name: DbName, env: NodeJS.ProcessEnv): string {
  const paths = resolveDataPaths(env);
  if (name === "catalog") return paths.catalogDb;
  if (name === "user") return paths.userDb;
  return resolveDlsiteCacheConfig(paths.dlsiteCacheDb, env).path;
}

function formatCell(value: unknown): string {
  if (value === null) return "NULL";
  if (value instanceof Uint8Array) return `<blob ${value.byteLength} bytes>`;
  return String(value).replaceAll("\n", "\\n");
}

/** bun:sqliteのcolumnNamesは重複名を畳むため、列数が合わないときは位置の番号を見出しにする。 */
function resolveColumnLabels(statement: Statement): string[] {
  const count = statement.columnTypes.length;
  if (statement.columnNames.length === count) return statement.columnNames;
  return Array.from({ length: count }, (_, index) => `#${index + 1}`);
}

function formatTable(columns: string[], rows: unknown[][]): string[] {
  const cells = rows.map((row) => columns.map((_, index) => formatCell(row[index])));
  const widths = columns.map((column, index) =>
    Math.max(Bun.stringWidth(column), ...cells.map((row) => Bun.stringWidth(row[index] ?? ""))),
  );
  const line = (values: string[]) =>
    values
      .map((value, index) => value + " ".repeat((widths[index] ?? 0) - Bun.stringWidth(value)))
      .join(" | ")
      .trimEnd();
  return [
    line(columns),
    widths.map((width) => "-".repeat(width)).join("-+-"),
    ...cells.map(line),
    `(${rows.length} rows)`,
  ];
}

/** bun:sqliteのprepareは最初の1文しか実行しないため、後続の文が黙って捨てられないよう先に弾く。 */
function hasMultipleStatements(sql: string): boolean {
  const closers: Record<string, string> = { "'": "'", '"': '"', "`": "`", "[": "]" };
  let sawSemicolon = false;
  let i = 0;
  while (i < sql.length) {
    const char = sql.charAt(i);
    if (sql.startsWith("--", i)) {
      const end = sql.indexOf("\n", i);
      i = end === -1 ? sql.length : end + 1;
    } else if (sql.startsWith("/*", i)) {
      const end = sql.indexOf("*/", i + 2);
      i = end === -1 ? sql.length : end + 2;
    } else if (char === ";") {
      sawSemicolon = true;
      i += 1;
    } else if (/\s/.test(char)) {
      i += 1;
    } else if (sawSemicolon) {
      return true;
    } else {
      const closer = closers[char];
      if (closer === undefined) {
        i += 1;
      } else {
        const end = sql.indexOf(closer, i + 1);
        i = end === -1 ? sql.length : end + 1;
      }
    }
  }
  return false;
}

export function runDbCli(argv: string[], env: NodeJS.ProcessEnv = process.env): DbCliResult {
  const write = argv.includes("--write");
  const positional = argv.filter((arg) => arg !== "--write");
  const [name, sql, ...extra] = positional;
  if (!isDbName(name) || sql === undefined || sql.trim() === "" || extra.length > 0) {
    return fail(USAGE);
  }
  if (hasMultipleStatements(sql)) return fail("SQLは1文だけ指定してください");

  let path: string;
  try {
    path = resolveDbPath(name, env);
  } catch (error) {
    return fail(errorMessage(error));
  }
  const header = `${name}: ${path}${write ? " (write)" : " (read-only)"}`;
  if (!existsSync(path)) return fail(header, `DBファイルが存在しません: ${path}`);

  let db: Database;
  try {
    db = write ? new Database(path, { readwrite: true }) : new Database(path, { readonly: true });
    applySqliteBusyTimeout(db);
    db.exec("PRAGMA foreign_keys = ON");
  } catch (error) {
    return fail(header, errorMessage(error));
  }
  let statement: Statement | undefined;
  try {
    statement = db.prepare(sql);
    if (statement.columnNames.length > 0) {
      const rows = statement.values() as unknown[][];
      return {
        exitCode: 0,
        stdout: [header, ...formatTable(resolveColumnLabels(statement), rows)],
        stderr: [],
      };
    }
    const { changes } = statement.run();
    return { exitCode: 0, stdout: [header, `changes: ${changes}`], stderr: [] };
  } catch (error) {
    const message = errorMessage(error);
    if (!write && /readonly/i.test(message)) {
      return fail(
        header,
        message,
        "書き込むには --write を付けてください（--write のときはサーバーを止めてから実行してください）",
      );
    }
    return fail(header, message);
  } finally {
    statement?.finalize();
    db.close();
  }
}

if (import.meta.main) {
  const result = runDbCli(Bun.argv.slice(2));
  for (const line of result.stdout) console.log(line);
  for (const line of result.stderr) console.error(line);
  process.exit(result.exitCode);
}
