import { createRequire } from "node:module";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

function bunVersion() {
  const result = spawnSync("bun", ["--version"], {
    encoding: "utf8",
    shell: process.platform === "win32",
  });
  return result.status === 0 ? result.stdout.trim() : "none";
}

function chromiumVersion(root) {
  const fromClient = createRequire(path.join(root, "client", "package.json"));
  const require = createRequire(fromClient.resolve("@playwright/test/package.json"));
  const browsersJson = path.join(
    path.dirname(require.resolve("playwright-core/package.json")),
    "browsers.json",
  );
  const chromium = JSON.parse(readFileSync(browsersJson, "utf8")).browsers.find(
    (browser) => browser.name === "chromium",
  );
  return `${chromium.browserVersion}@${chromium.revision}`;
}

/** 結果に影響する実行環境。MIMIMILLI_* の環境変数（シナリオ指定など）も含める。 */
export function describeEnvironment(root, kind) {
  const environment = {
    node: process.version,
    bun: bunVersion(),
    platform: `${process.platform}-${process.arch}`,
  };
  if (kind === "smoke") environment.chromium = chromiumVersion(root);
  for (const [name, value] of Object.entries(process.env)) {
    if (name.startsWith("MIMIMILLI_")) environment[name] = value ?? "";
  }
  return environment;
}
