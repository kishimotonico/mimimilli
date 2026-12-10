import { fileURLToPath } from "node:url";
import { defineConfig, mergeConfig } from "vite";
import baseConfig from "./vite.config.ts";

const fromRoot = (path: string) => fileURLToPath(new URL(path, import.meta.url));

// smoke 用のビルド。本番と同じバンドルに、popoverMenu の harness を入口として足す。
export default defineConfig(async (env) =>
  mergeConfig(await baseConfig(env), {
    build: {
      outDir: "dist-smoke",
      emptyOutDir: true,
      rollupOptions: {
        input: {
          index: fromRoot("./index.html"),
          popoverMenuHarness: fromRoot("./tests/smoke/harness/popover-menu.html"),
        },
      },
    },
  }),
);
