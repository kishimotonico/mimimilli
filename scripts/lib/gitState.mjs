import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { affectsKind } from "./testScope.mjs";

function git(args, cwd) {
  const result = spawnSync("git", args, { cwd, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  if (result.status !== 0) {
    throw new Error(`git ${args.join(" ")} に失敗しました: ${result.stderr.trim()}`);
  }
  return result.stdout;
}

const splitNul = (out) => out.split("\0").filter(Boolean);

export function repoRoot(cwd = process.cwd()) {
  return git(["rev-parse", "--show-toplevel"], cwd).trim();
}

/** 全 worktree で共通の .git ディレクトリ（絶対パス）。 */
export function commonDir(cwd = process.cwd()) {
  return path.resolve(cwd, git(["rev-parse", "--git-common-dir"], cwd).trim());
}

/** kind の結果に効くパスだけの、HEAD の内容のハッシュ。 */
export function effectiveTreeHash(cwd, kind) {
  const entries = splitNul(git(["ls-tree", "-r", "-z", "HEAD"], cwd)).filter((entry) =>
    affectsKind(entry.slice(entry.indexOf("\t") + 1), kind),
  );
  return createHash("sha256").update(entries.join("\0")).digest("hex");
}

/** 未コミット・未追跡の変更（ignore 済みを除く）のパス。改名・コピーは両方のパスを返す。 */
export function dirtyPaths(cwd) {
  const fields = splitNul(git(["status", "--porcelain=v1", "-z", "--untracked-files=all"], cwd));
  const result = [];
  for (let i = 0; i < fields.length; i++) {
    const field = fields[i];
    result.push(field.slice(3));
    if (field[0] === "R" || field[0] === "C") result.push(fields[++i]);
  }
  return result;
}

/** kind の結果に効く未コミット・未追跡の変更。無ければ空配列。 */
export function effectiveDirtyPaths(cwd, kind) {
  return dirtyPaths(cwd).filter((file) => affectsKind(file, kind));
}

export function mergeBase(cwd, baseRef = "master") {
  return git(["merge-base", "HEAD", baseRef], cwd).trim();
}

/** base からの差分と未コミット・未追跡の変更の、リポジトリ相対パス（posix）。 */
export function changedFiles(cwd, base) {
  const tracked = splitNul(git(["diff", "--name-only", "--no-renames", "-z", base], cwd));
  const untracked = splitNul(git(["ls-files", "--others", "--exclude-standard", "-z"], cwd));
  return [...new Set([...tracked, ...untracked])];
}

/**
 * node_modules が pnpm-lock.yaml と食い違っていれば、その理由。揃っていれば null。
 * pnpm は install 時点の lockfile を node_modules/.pnpm/lock.yaml に写す。改行は正規化して比べる。
 */
export function installMismatch(root) {
  const read = (file) => {
    try {
      return readFileSync(path.join(root, file), "utf8").replaceAll("\r\n", "\n");
    } catch {
      return null;
    }
  };
  const installed = read("node_modules/.pnpm/lock.yaml");
  if (installed === null) return "pnpm install が済んでいないので記録を使いません。";
  if (installed !== read("pnpm-lock.yaml")) {
    return "node_modules が pnpm-lock.yaml と食い違っている（pnpm install が必要）ので記録を使いません。";
  }
  return null;
}
