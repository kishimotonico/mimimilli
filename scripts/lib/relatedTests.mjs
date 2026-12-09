// 変えたファイルに関係する client と server のテストを選ぶ。
// client は vitest related に任せ、server（bun test に related が無い）は import の逆引きで選ぶ。
import path from "node:path";

const IGNORED_PREFIXES = ["docs/", "backlog/", "scripts/", ".claude/", ".trash/", ".github/"];
const IGNORED_ROOT_FILES = [/^\.gitignore$/, /^\.oxlintrc/, /^\.oxfmtrc/, /^\.editorconfig$/];

const SCRIPT_EXT = /\.(ts|tsx|mts)$/;

const NONE = { mode: "none" };
const ALL = { mode: "all" };

/** 変更ファイル（リポジトリ相対の posix パス）を、client と server それぞれの実行範囲に分ける。 */
export function classifyChanges(files) {
  let client = [];
  let server = [];
  let clientAll = false;
  let serverAll = false;
  let sharedChanged = false;

  for (const file of files) {
    if (file.endsWith(".md")) continue;
    if (IGNORED_PREFIXES.some((prefix) => file.startsWith(prefix))) continue;
    if (!file.includes("/") && IGNORED_ROOT_FILES.some((pattern) => pattern.test(file))) continue;

    if (file.startsWith("shared/")) {
      if (/^shared\/(src|testing)\//.test(file) && SCRIPT_EXT.test(file)) {
        sharedChanged = true;
        client.push(file);
        server.push(file);
      } else {
        clientAll = true;
        serverAll = true;
      }
    } else if (file.startsWith("client/")) {
      if (file.startsWith("client/tests/smoke")) continue;
      if (/^client\/(src|tests\/unit)\//.test(file) && file !== "client/tests/unit/setup.ts") {
        client.push(file);
      } else {
        clientAll = true;
      }
    } else if (file.startsWith("server/")) {
      if (
        /^server\/(src|tests)\//.test(file) &&
        SCRIPT_EXT.test(file) &&
        file !== "server/tests/preload.ts"
      ) {
        server.push(file);
      } else {
        serverAll = true;
      }
    } else {
      clientAll = true;
      serverAll = true;
    }
  }

  return {
    sharedChanged,
    client: clientAll ? ALL : client.length ? { mode: "related", files: client } : NONE,
    server: serverAll ? ALL : server.length ? { mode: "related", files: server } : NONE,
  };
}

const IMPORT_PATTERN =
  /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*)["']([^"']+)["']/g;

const SHARED_ENTRIES = {
  "@mimimilli/shared": "shared/src/index.ts",
  "@mimimilli/shared/testing": "shared/testing/randomCondition.ts",
};

/** ソースから import 先（リポジトリ相対）を取り出す。解決できない specifier は捨てる。 */
export function resolveImports(fromFile, source, exists) {
  const result = [];
  for (const match of source.matchAll(IMPORT_PATTERN)) {
    const specifier = match[1];
    const shared = SHARED_ENTRIES[specifier];
    if (shared) {
      result.push(shared);
      continue;
    }
    if (!specifier.startsWith(".")) continue;
    const base = path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), specifier));
    const resolved = [base, `${base}.ts`, `${base}/index.ts`].find((candidate) =>
      exists(candidate),
    );
    if (resolved) result.push(resolved);
  }
  return result;
}

/** 変えたファイルから import を逆にたどって届くテストを返す。graph は file -> import 先の配列。 */
export function reachTests({ graph, changed, isTest }) {
  const importers = new Map();
  for (const [file, imports] of graph) {
    for (const target of imports) {
      if (!importers.has(target)) importers.set(target, []);
      importers.get(target).push(file);
    }
  }
  const seen = new Set(changed);
  const queue = [...changed];
  while (queue.length > 0) {
    const current = queue.pop();
    for (const importer of importers.get(current) ?? []) {
      if (seen.has(importer)) continue;
      seen.add(importer);
      queue.push(importer);
    }
  }
  return [...seen].filter((file) => isTest(file)).sort();
}
