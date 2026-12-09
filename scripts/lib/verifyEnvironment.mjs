import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

// bun の版は pnpm-lock.yaml（tree に入る）で決まるので、キーには入れない。
const ENV_NAMES = ["TZ", "LANG", "NODE_OPTIONS", "CI"];
const ENV_FILE_DIRS = ["", "client", "server", "shared"];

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

/** ルートと各パッケージの .env* の内容のハッシュ。git に入らないので tree では拾えない。 */
function envFilesHash(root) {
  const hash = createHash("sha256");
  for (const dir of ENV_FILE_DIRS) {
    const absolute = path.join(root, dir);
    for (const name of readdirSync(absolute)
      .filter((entry) => entry.startsWith(".env"))
      .sort()) {
      hash.update(`${dir}/${name}\0`).update(readFileSync(path.join(absolute, name)));
    }
  }
  return hash.digest("hex").slice(0, 16);
}

/** 結果に影響する実行環境。 */
export function describeEnvironment(root, kind) {
  const environment = {
    node: process.version,
    platform: `${process.platform}-${process.arch}`,
    envFiles: envFilesHash(root),
  };
  if (kind === "smoke") environment.chromium = chromiumVersion(root);
  for (const name of ENV_NAMES) environment[name] = process.env[name] ?? "";
  for (const [name, value] of Object.entries(process.env)) {
    if (name.startsWith("MIMIMILLI_")) environment[name] = value ?? "";
  }
  return environment;
}
