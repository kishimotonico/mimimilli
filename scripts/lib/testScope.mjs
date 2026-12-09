// 「どのパスがどの検証に効くか」の定義。test:related の分類と、verify の記録のキー・クリーン判定が共通で使う。
import path from "node:path";

const IGNORED_PREFIXES = ["docs/", "backlog/", "scripts/", ".claude/", ".trash/", ".github/"];
const IGNORED_ROOT_FILES = [/^\.gitignore$/, /^\.oxlintrc/, /^\.oxfmtrc/, /^\.editorconfig$/];

/** どの検証にも効かないパス。scripts/ は node --test（pnpm check）で見るので、server が読む ts だけ効く。 */
export function isIgnoredPath(file) {
  if (file.endsWith(".md")) return true;
  if (!file.includes("/")) return IGNORED_ROOT_FILES.some((pattern) => pattern.test(file));
  if (file.startsWith("scripts/")) return !/\.(ts|tsx|mts)$/.test(file);
  return IGNORED_PREFIXES.some((prefix) => file.startsWith(prefix));
}

/** pnpm test:smoke だけに効くパス。 */
export function isSmokeOnlyPath(file) {
  return /^client\/tests\/(smoke|smoke-support)\//.test(file);
}

/** kind（test | smoke）の結果に効くパスか。 */
export function affectsKind(file, kind) {
  if (isIgnoredPath(file)) return false;
  return kind === "smoke" || !isSmokeOnlyPath(file);
}

const CLIENT_RELATED = /^client\/(src|tests\/(unit|helpers))\/.+\.(ts|tsx)$/;

/**
 * 変更ファイル（リポジトリ相対の posix パス）を、client と server それぞれの実行範囲に分ける。
 * server は bun test に related が無く、Worker・spawn・ファイル読みの依存を追えないので、効く変更があれば全件。
 * client は vitest related に渡す。ts 以外・設定・setup・消えたファイルは全件。
 */
export function classifyChanges(files, { exists = () => true } = {}) {
  const related = [];
  let clientAll = false;
  let serverAll = false;

  for (const file of files) {
    if (isIgnoredPath(file) || isSmokeOnlyPath(file)) continue;
    if (file.startsWith("shared/")) {
      serverAll = true;
      if (/^shared\/(src|testing)\/.+\.ts$/.test(file) && exists(file)) related.push(file);
      else clientAll = true;
    } else if (file.startsWith("client/")) {
      if (CLIENT_RELATED.test(file) && file !== "client/tests/unit/setup.ts" && exists(file)) {
        related.push(file);
      } else {
        clientAll = true;
      }
    } else if (file.startsWith("server/") || file.startsWith("scripts/")) {
      serverAll = true;
    } else {
      clientAll = true;
      serverAll = true;
    }
  }

  return {
    client: clientAll
      ? { mode: "all" }
      : related.length
        ? { mode: "related", files: related }
        : { mode: "none" },
    server: { mode: serverAll ? "all" : "none" },
  };
}

/** vitest related（client で実行）に渡す、client からの相対パス。 */
function toClientRelativePath(file) {
  return file.startsWith("client/") ? file.slice("client/".length) : path.posix.join("..", file);
}

/** classifyChanges の結果を、pnpm に渡す手順にする。 */
export function planSteps(plan) {
  const steps = [];
  if (plan.client.mode === "all") {
    steps.push({ label: "client 全件", args: ["--filter", "@mimimilli/client", "test"] });
  } else if (plan.client.mode === "related") {
    steps.push({
      label: `client related（変更 ${plan.client.files.length} 件）`,
      args: [
        "--filter",
        "@mimimilli/client",
        "exec",
        "vitest",
        "related",
        "--run",
        "--passWithNoTests",
        ...plan.client.files.map(toClientRelativePath),
      ],
    });
  }
  if (plan.server.mode === "all") {
    steps.push({ label: "server 全件", args: ["--filter", "@mimimilli/server", "test"] });
  }
  return steps;
}
