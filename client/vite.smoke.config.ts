import { fileURLToPath } from "node:url";
import { defineConfig, mergeConfig } from "vite";
import baseConfig from "./vite.config.ts";

const fromRoot = (path: string) => fileURLToPath(new URL(path, import.meta.url));

// smoke 用のビルド。本番の設定に、popoverMenu の harness を入口として足す。
// 入口が増えるので、チャンクの分け方は本番（client/dist）と同じにならない。落ちたときのスタックを読めるようソースマップも出す。
export default defineConfig(async (env) =>
  mergeConfig(await baseConfig(env), {
    build: {
      outDir: "dist-smoke",
      emptyOutDir: true,
      sourcemap: true,
      rollupOptions: {
        input: {
          index: fromRoot("./index.html"),
          popoverMenuHarness: fromRoot("./tests/smoke/harness/popover-menu.html"),
        },
      },
    },
  }),
);
