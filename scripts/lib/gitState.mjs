import { spawnSync } from "node:child_process";
import path from "node:path";

function git(args, cwd) {
  const result = spawnSync("git", args, { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (result.status !== 0) {
    throw new Error(`git ${args.join(" ")} に失敗しました: ${result.stderr.trim()}`);
  }
  return result.stdout.trim();
}

export function repoRoot(cwd = process.cwd()) {
  return git(["rev-parse", "--show-toplevel"], cwd);
}

/** 全 worktree で共通の .git ディレクトリ（絶対パス）。 */
export function commonDir(cwd = process.cwd()) {
  return path.resolve(cwd, git(["rev-parse", "--git-common-dir"], cwd));
}

export function treeHash(cwd) {
  return git(["rev-parse", "HEAD^{tree}"], cwd);
}

/** 未コミット・未追跡の変更（ignore 済みを除く）。無ければ空配列。 */
export function dirtyPaths(cwd) {
  const out = git(["status", "--porcelain", "--untracked-files=all"], cwd);
  return out === "" ? [] : out.split("\n");
}

export function mergeBase(cwd, baseRef = "master") {
  return git(["merge-base", "HEAD", baseRef], cwd);
}

/** base からの差分と未コミット・未追跡の変更の、リポジトリ相対パス（posix）。 */
export function changedFiles(cwd, base) {
  const tracked = git(["diff", "--name-only", "--no-renames", base], cwd);
  const untracked = git(["ls-files", "--others", "--exclude-standard"], cwd);
  return [...new Set([...tracked.split("\n"), ...untracked.split("\n")].filter(Boolean))];
}
