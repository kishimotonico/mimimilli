// oxlint を pnpm・シェルを介さず node で直接起動する（Windows では pnpm.cmd をシェルなしで起動できないため）。
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const oxlintPackage = createRequire(import.meta.url)("oxlint/package.json");
const oxlintBin = path.join(
  path.dirname(createRequire(import.meta.url).resolve("oxlint/package.json")),
  oxlintPackage.bin.oxlint,
);
const oxlintrcPath = path.join(repoRoot, ".oxlintrc.json");

export function runOxlint(targets) {
  const result = spawnSync(
    process.execPath,
    [oxlintBin, "-c", oxlintrcPath, "--format", "unix", ...targets],
    { cwd: repoRoot, encoding: "utf8" },
  );
  if (result.error) {
    throw new Error(`oxlint の起動に失敗しました: ${result.error.message}`, {
      cause: result.error,
    });
  }
  return result;
}
