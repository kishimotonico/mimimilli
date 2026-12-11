import { createRequire } from "node:module";
import { dirname } from "node:path";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);

function versionFrom(fromDir: string, name: string): string {
  const path = createRequire(`${fromDir}/`).resolve(`${name}/package.json`);
  return (require(path) as { version: string }).version;
}

describe("@zag-js/dismissable", () => {
  it("直接依存の版が、Ark UI の部品が使う版と一致する（層のスタックを1つに保つ）", () => {
    const arkDir = dirname(require.resolve("@ark-ui/react/package.json"));
    const menuDir = dirname(createRequire(`${arkDir}/`).resolve("@zag-js/menu/package.json"));
    expect(versionFrom(process.cwd(), "@zag-js/dismissable")).toBe(
      versionFrom(menuDir, "@zag-js/dismissable"),
    );
  });
});
