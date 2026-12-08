#!/usr/bin/env node
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildOxlintLayerOverrides,
  isGeneratedLayerOverride,
  listSlices,
  oxlintRestricted,
  TEST_ONLY_IMPORT_RESTRICTIONS,
  TOOLTIP_IMPORT_RESTRICTIONS,
} from "./layer-boundary-rules.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const oxlintrcPath = path.join(repoRoot, ".oxlintrc.json");

const ALWAYS_RESTRICTED = [...TOOLTIP_IMPORT_RESTRICTIONS, ...TEST_ONLY_IMPORT_RESTRICTIONS];

function withTooltipRestrictions(override) {
  const rule = override.rules?.["no-restricted-imports"];
  if (!rule) return override;
  const [severity, options] = rule;
  const patterns = [
    ...(options.patterns ?? []).filter(
      (pattern) => !ALWAYS_RESTRICTED.some((r) => r.group[0] === pattern.group[0]),
    ),
    ...ALWAYS_RESTRICTED,
  ];
  return {
    ...override,
    rules: { ...override.rules, "no-restricted-imports": [severity, { ...options, patterns }] },
  };
}

/** tests/ だけは @mimimilli/shared/testing を読める（ツールチップの制限は同じ） */
const TESTS_GLOB = "**/tests/**";
const testsOverride = () => ({
  files: [TESTS_GLOB],
  rules: { "no-restricted-imports": oxlintRestricted(TOOLTIP_IMPORT_RESTRICTIONS) },
});

export async function nextOxlintConfig(repoRootPath = repoRoot) {
  const config = JSON.parse(await readFile(path.join(repoRootPath, ".oxlintrc.json"), "utf8"));
  const generated = buildOxlintLayerOverrides(await listSlices(repoRootPath));
  const preserved = (config.overrides ?? [])
    .filter(
      (override) => !isGeneratedLayerOverride(override) && !override.files?.includes(TESTS_GLOB),
    )
    .map(withTooltipRestrictions);
  return {
    ...config,
    rules: {
      ...config.rules,
      "no-restricted-imports": oxlintRestricted(ALWAYS_RESTRICTED),
    },
    overrides: [...generated, ...preserved, testsOverride()],
  };
}

async function main() {
  const next = await nextOxlintConfig();
  await writeFile(oxlintrcPath, `${JSON.stringify(next, null, 2)}\n`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main();
}
