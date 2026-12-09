import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { availableParallelism } from "node:os";

// フルの test 1回でホストの全コアを使い切らない上限。値の根拠は TASK-579 の実装メモ。
const MAX_WORKERS = Math.max(2, Math.floor(availableParallelism() / 2));

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "happy-dom",
    pool: "threads",
    maxWorkers: MAX_WORKERS,
    globals: true,
    restoreMocks: true,
    include: ["tests/unit/**/*.test.ts?(x)"],
    setupFiles: "./tests/unit/setup.ts",
  },
});
