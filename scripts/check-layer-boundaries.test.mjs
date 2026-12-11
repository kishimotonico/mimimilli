import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

import { collectImports } from "./check-layer-boundaries.mjs";
import {
  buildOxlintLayerOverrides,
  isGeneratedLayerOverride,
  listSlices,
} from "./layer-boundary-rules.mjs";
import { runOxlint } from "./lib/runOxlint.mjs";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, "..");
const boundaryScript = path.join(scriptDir, "check-layer-boundaries.mjs");
const oxlintrcPath = path.join(repoRoot, ".oxlintrc.json");

function reportedPathPattern(file) {
  return new RegExp(`${file.replaceAll(".", "\\.").replaceAll("/", "[\\\\/]")}:`);
}

function runBoundaryCheck(root = repoRoot) {
  return spawnSync(process.execPath, [boundaryScript], {
    cwd: repoRoot,
    encoding: "utf8",
    env: { ...process.env, LAYER_BOUNDARY_ROOT: root },
  });
}

const RULE_PROBES = [
  {
    name: "shared → features",
    file: "client/src/shared/__boundary_probe__.ts",
    source: 'export const load = () => import("../features/library/ui/LibraryView");\n',
    oxlintSource: 'export { default } from "../features/library/ui/LibraryView";\n',
    message: "shared から entities/widgets/features/app への import は禁止",
  },
  {
    name: "entities → features",
    file: "client/src/entities/__boundary_probe__.ts",
    source: 'export { default } from "../features/library/ui/LibraryView";\n',
    message: "entities から widgets/features/app への import は禁止",
  },
  {
    name: "entities → widgets",
    file: "client/src/entities/__boundary_probe_widgets__.ts",
    source: 'export { default } from "../widgets/work-list/ui/WorkGrid";\n',
    message: "entities から widgets/features/app への import は禁止",
  },
  {
    name: "widgets → features",
    file: "client/src/widgets/work-list/__boundary_probe__.ts",
    source: 'export { default } from "../../features/library/ui/LibraryView";\n',
    message: "widgets から features/app への import は禁止",
    // oxlint の override は本物のツリーにある slice ごとに作られるので、その slice がまだ無い間は検査できない
    slice: ["widgets", "work-list"],
  },
  {
    name: "widgets sibling",
    file: "client/src/widgets/work-list/__boundary_probe_sibling__.ts",
    source: 'export { WorkTags } from "../work-detail/ui/WorkTags";\n',
    message: "widgets/work-list から widgets/work-detail への sibling import は禁止",
    slice: ["widgets", "work-list", "work-detail"],
  },
  {
    name: "features → app",
    file: "client/src/features/library/__boundary_probe__.ts",
    source: 'export { default } from "../../app/App";\n',
    message: "features から app への import は禁止",
  },
  {
    name: "features sibling",
    file: "client/src/features/library/__boundary_probe_sibling__.ts",
    source: 'export { default } from "../player/ui/PlayerDock";\n',
    message: "features/library から features/player への sibling import は禁止",
  },
  {
    name: "routes → adapters",
    file: "server/src/routes/__boundary_probe__.ts",
    source: 'export { CatalogWorkRepository } from "../adapters/real/catalogWorkRepository.ts";\n',
    message: "routes から adapters への直接 import は禁止",
  },
  {
    name: "adapters → routes",
    file: "server/src/adapters/__boundary_probe__.ts",
    source: 'export { worksRoute } from "../routes/works.ts";\n',
    message: "adapters から routes への import は禁止",
  },
  {
    name: "core → adapters",
    file: "server/src/core/__boundary_probe__.ts",
    source: 'export { Scanner } from "../adapters/real/scanner.ts";\n',
    message: "core から adapters への import は禁止",
  },
  {
    name: "core → routes",
    file: "server/src/core/__boundary_probe_routes__.ts",
    source: 'export { worksRoute } from "../routes/works.ts";\n',
    message: "core から routes への import は禁止",
  },
  {
    name: "fixture → real",
    file: "server/src/adapters/fixture/__boundary_probe__.ts",
    source: 'export { Scanner } from "../real/scanner.ts";\n',
    message: "adapters/fixture から adapters/real への import は禁止",
  },
  {
    name: "real → fixture",
    file: "server/src/adapters/real/__boundary_probe__.ts",
    source: 'export { createFixtureAdapter } from "../fixture/index.ts";\n',
    message: "adapters/real から adapters/fixture への import は禁止",
  },
];

// 本物のソースツリーには書かず、一時ディレクトリに規則の対象になるディレクトリだけを作ってプローブを置く
const PROBE_SKELETON_DIRS = [
  "client/src/app",
  "client/src/widgets/work-list",
  "client/src/widgets/work-detail",
  "client/src/features/library",
  "client/src/features/player",
];

async function withProbes(selectSource, fn) {
  const root = await mkdtemp(path.join(os.tmpdir(), "layer-boundary-"));
  try {
    for (const dir of PROBE_SKELETON_DIRS) {
      await mkdir(path.join(root, dir), { recursive: true });
    }
    const written = [];
    for (const probe of RULE_PROBES) {
      const probeFile = path.join(root, probe.file);
      await mkdir(path.dirname(probeFile), { recursive: true });
      await writeFile(probeFile, selectSource(probe), "utf8");
      written.push(probeFile);
    }
    await fn(written, root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test("collectImports collects dynamic import string literals", () => {
  const source = `const View = lazy(() => import("../features/files/ui/FilesView"));`;
  assert.deepEqual(collectImports(source), ["../features/files/ui/FilesView"]);
});

test("collectImports collects static and dynamic imports", () => {
  const source = `
    import { x } from "./a";
    const m = () => import("./b");
  `;
  assert.deepEqual(collectImports(source), ["./a", "./b"]);
});

test("collectImports collects TypeScript import type expressions without affecting boundary checks", () => {
  const source = `type X = import("@mimimilli/shared").TagFilters;`;
  assert.deepEqual(collectImports(source), ["@mimimilli/shared"]);
});

test("oxlint のレイヤー overrides は layer-boundary-rules から導出される", async () => {
  const config = JSON.parse(await readFile(oxlintrcPath, "utf8"));
  const expected = buildOxlintLayerOverrides(await listSlices(repoRoot));
  const actual = (config.overrides ?? []).filter(isGeneratedLayerOverride);
  assert.deepEqual(actual, expected);
  assert.ok(
    (config.overrides ?? []).some((override) => override.files?.includes("**/App.tsx")),
    "App.tsx 固有の制限は手書きのまま残る",
  );
});

test("境界スクリプトが各レイヤー規則の意図的な違反を検知する", async () => {
  await withProbes(
    (probe) => probe.source,
    async (_written, root) => {
      const result = runBoundaryCheck(root);
      assert.notEqual(result.status, 0, result.stdout + result.stderr);
      for (const probe of RULE_PROBES) {
        assert.match(result.stderr, new RegExp(probe.message.replaceAll("/", "\\/")), probe.name);
      }
    },
  );
});

test("oxlint が各レイヤー規則の意図的な違反を検知する", async () => {
  await withProbes(
    (probe) => probe.oxlintSource ?? probe.source,
    async (written) => {
      const slices = await listSlices(repoRoot);
      const result = runOxlint(written);
      const output = `${result.stdout}\n${result.stderr}`;
      assert.notEqual(result.status, 0, output);
      for (const probe of RULE_PROBES) {
        if (probe.slice) {
          const [layer, ...names] = probe.slice;
          if (!names.every((name) => slices[layer].includes(name))) continue;
        }
        assert.match(output, reportedPathPattern(probe.file), probe.name);
      }
      assert.match(output, /no-restricted-imports/);
    },
  );
});

test("usePlaybackLifecycle は app 層の外で import できない", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "lifecycle-import-"));
  try {
    const source =
      'import { usePlaybackLifecycle } from "../../entities/player/model/PlaybackServiceProvider";\nexport const x = usePlaybackLifecycle;\n';
    const files = ["client/src/features/player/__probe_f__.tsx", "client/src/app/__probe_a__.tsx"];
    for (const file of files) {
      await mkdir(path.dirname(path.join(root, file)), { recursive: true });
      await writeFile(path.join(root, file), source, "utf8");
    }
    const result = runOxlint([root]);
    const output = `${result.stdout}\n${result.stderr}`;
    assert.match(output, reportedPathPattern(files[0]), files[0]);
    assert.doesNotMatch(output, /__probe_a__/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("Ark UI の Tooltip は shared/ui/tooltip の外で import できない", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "tooltip-import-"));
  try {
    const sources = {
      "client/src/features/player/__probe_sub__.tsx":
        'import { Tooltip } from "@ark-ui/react/tooltip";\nexport const x = Tooltip;\n',
      "client/src/features/library/__probe_root__.tsx":
        'import { Tooltip } from "@ark-ui/react";\nexport const x = Tooltip;\n',
      "client/src/shared/__probe_shared__.tsx":
        'import { useTooltip } from "@ark-ui/react/tooltip";\nexport const x = useTooltip;\n',
      "client/src/main.tsx":
        'import { Tooltip } from "@ark-ui/react/tooltip";\nexport const x = Tooltip;\n',
    };
    const allowed = "client/src/shared/ui/tooltip/__probe_allowed__.tsx";
    for (const [file, source] of Object.entries({
      ...sources,
      [allowed]: sources["client/src/main.tsx"],
    })) {
      await mkdir(path.dirname(path.join(root, file)), { recursive: true });
      await writeFile(path.join(root, file), source, "utf8");
    }
    const result = runOxlint([root]);
    const output = `${result.stdout}\n${result.stderr}`;
    for (const file of Object.keys(sources)) {
      assert.match(output, reportedPathPattern(file), file);
    }
    assert.doesNotMatch(output, /__probe_allowed__/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
