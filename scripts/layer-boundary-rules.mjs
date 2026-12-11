import { readdir } from "node:fs/promises";
import path from "node:path";

const RELATIVE_PREFIXES = ["../", "../../", "../../../", "../../../../", "../../../../../"];

// 下から shared → entities → widgets → features → app。上の層への import は禁止。
export const CLIENT_LAYER_RULES = [
  {
    from: "shared",
    to: ["entities", "widgets", "features", "app"],
    message: "shared から entities/widgets/features/app への import は禁止",
  },
  {
    from: "entities",
    to: ["widgets", "features", "app"],
    message: "entities から widgets/features/app への import は禁止",
  },
  {
    from: "widgets",
    to: ["features", "app"],
    message: "widgets から features/app への import は禁止",
  },
  {
    from: "features",
    to: ["app"],
    message: "features から app への import は禁止",
  },
];

/** slice（直下のディレクトリ）が互いに import しない層 */
export const SLICED_LAYERS = ["widgets", "features"];

const TOOLTIP_IMPORT_MESSAGE =
  "Ark UI の Tooltip は shared/ui/tooltip の中だけで使う。WithTooltip か IconButton を通す";

export const TOOLTIP_IMPORT_RESTRICTIONS = [
  { group: ["@ark-ui/react/tooltip"], message: TOOLTIP_IMPORT_MESSAGE },
  {
    group: ["@ark-ui/react"],
    importNamePattern: "^(Tooltip|useTooltip)",
    message: TOOLTIP_IMPORT_MESSAGE,
  },
];

const TEST_ONLY_IMPORT_MESSAGE =
  "@mimimilli/shared/testing はテスト専用。client/src と server/src から import しない";

/** どの層でも守る。tests/ だけが @mimimilli/shared/testing を読める */
export const TEST_ONLY_IMPORT_RESTRICTIONS = [
  { group: ["@mimimilli/shared/testing"], message: TEST_ONLY_IMPORT_MESSAGE },
];

const APP_ONLY_IMPORT_MESSAGE =
  "usePlaybackLifecycle は root 再設定の配線（app 層）だけが使う。画面は usePlaybackService を通す";

/** app 層以外の client の層で守る */
export const APP_ONLY_IMPORT_RESTRICTIONS = [
  {
    group: ["**/PlaybackServiceProvider"],
    importNamePattern: "^usePlaybackLifecycle$",
    message: APP_ONLY_IMPORT_MESSAGE,
  },
];

const TOOLTIP_FOLDER_GLOB = "**/client/src/shared/ui/tooltip/**";

export const SLICE_SIBLING_MESSAGE = (layer, from, to) =>
  `${layer}/${from} から ${layer}/${to} への sibling import は禁止`;

export const SERVER_LAYER_RULES = [
  {
    from: "routes",
    to: "adapters",
    message: "routes から adapters への直接 import は禁止",
  },
  {
    from: "adapters",
    to: "routes",
    message: "adapters から routes への import は禁止",
  },
  {
    from: "core",
    to: "routes",
    message: "core から routes への import は禁止",
  },
  {
    from: "core",
    to: "adapters",
    message: "core から adapters への import は禁止",
  },
  {
    from: "adapters/fixture",
    to: "adapters/real",
    message: "adapters/fixture から adapters/real への import は禁止",
  },
  {
    from: "adapters/real",
    to: "adapters/fixture",
    message: "adapters/real から adapters/fixture への import は禁止",
  },
];

export function relativeAndGlobGroups(segments) {
  const joined = segments.join("/");
  const last = segments[segments.length - 1];
  const groups = [`**/${joined}/**`];
  for (const prefix of RELATIVE_PREFIXES) {
    groups.push(`${prefix}${joined}/**`);
    if (segments.length > 1) groups.push(`${prefix}${last}/**`);
  }
  return groups;
}

export function siblingImportGroups(layer, sliceName) {
  const groups = [`**/${layer}/${sliceName}/**`];
  for (const prefix of RELATIVE_PREFIXES) {
    groups.push(`${prefix}${sliceName}/**`);
  }
  return groups;
}

export function oxlintRestricted(patterns) {
  return [
    "error",
    {
      patterns: patterns.map(({ group, message, importNamePattern }) => ({
        group,
        message,
        ...(importNamePattern && { importNamePattern }),
      })),
    },
  ];
}

/** 層の直下のディレクトリ名。層のディレクトリがまだ無ければ空 */
export async function listSliceNames(repoRoot, layer) {
  const layerRoot = path.join(repoRoot, "client/src", layer);
  try {
    return (await readdir(layerRoot, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
  } catch (error) {
    if (error?.code === "ENOENT") return [];
    throw error;
  }
}

/** slice を持つ層ごとの slice 名 */
export async function listSlices(repoRoot) {
  return Object.fromEntries(
    await Promise.all(
      SLICED_LAYERS.map(async (layer) => [layer, await listSliceNames(repoRoot, layer)]),
    ),
  );
}

export function buildOxlintLayerOverrides(slices) {
  const overrides = [];

  for (const rule of CLIENT_LAYER_RULES.filter((item) => !SLICED_LAYERS.includes(item.from))) {
    const patterns = rule.to.map((to) => ({
      group: relativeAndGlobGroups([to]),
      message: rule.message,
    }));
    overrides.push({
      files: [`**/client/src/${rule.from}/**`],
      rules: {
        "no-restricted-imports": oxlintRestricted([
          ...patterns,
          ...TOOLTIP_IMPORT_RESTRICTIONS,
          ...TEST_ONLY_IMPORT_RESTRICTIONS,
          ...APP_ONLY_IMPORT_RESTRICTIONS,
        ]),
      },
    });
    if (rule.from === "shared") {
      // tooltip/ の中だけは Ark のツールチップを import できる。shared の規則は後勝ちで置き換わるので再掲する
      overrides.push({
        files: [TOOLTIP_FOLDER_GLOB],
        rules: {
          "no-restricted-imports": oxlintRestricted([
            ...patterns,
            ...TEST_ONLY_IMPORT_RESTRICTIONS,
            ...APP_ONLY_IMPORT_RESTRICTIONS,
          ]),
        },
      });
    }
  }

  for (const layer of SLICED_LAYERS) {
    const layerRule = CLIENT_LAYER_RULES.find((rule) => rule.from === layer);
    const names = slices[layer] ?? [];
    for (const from of names) {
      const patterns = [
        ...layerRule.to.map((to) => ({
          group: relativeAndGlobGroups([to]),
          message: layerRule.message,
        })),
        ...names
          .filter((name) => name !== from)
          .map((to) => ({
            group: siblingImportGroups(layer, to),
            message: SLICE_SIBLING_MESSAGE(layer, from, to),
          })),
        ...TOOLTIP_IMPORT_RESTRICTIONS,
        ...TEST_ONLY_IMPORT_RESTRICTIONS,
        ...APP_ONLY_IMPORT_RESTRICTIONS,
      ];
      overrides.push({
        files: [`**/client/src/${layer}/${from}/**`],
        rules: {
          "no-restricted-imports": oxlintRestricted(patterns),
        },
      });
    }
  }

  const serverByFrom = new Map();
  for (const rule of SERVER_LAYER_RULES) {
    const list = serverByFrom.get(rule.from) ?? [];
    list.push(rule);
    serverByFrom.set(rule.from, list);
  }
  for (const [from, rules] of serverByFrom) {
    overrides.push({
      files: [`**/server/src/${from}/**`],
      rules: {
        "no-restricted-imports": oxlintRestricted([
          ...rules.map((rule) => ({
            group: relativeAndGlobGroups(rule.to.split("/")),
            message: rule.message,
          })),
          ...TEST_ONLY_IMPORT_RESTRICTIONS,
        ]),
      },
    });
  }

  return overrides;
}

export function isGeneratedLayerOverride(override) {
  const files = override.files ?? [];
  const hasRestricted = Boolean(override.rules?.["no-restricted-imports"]);
  if (!hasRestricted) return false;
  return files.some(
    (file) => file.startsWith("**/client/src/") || file.startsWith("**/server/src/"),
  );
}
