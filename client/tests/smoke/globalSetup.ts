import { fileURLToPath } from "node:url";
import { build } from "vite";
import { holdsSession } from "../../../scripts/lib/smokeSession.mjs";
import { acquireSmokeLock } from "./smokeLock.ts";

const CLIENT_ROOT = fileURLToPath(new URL("../../", import.meta.url));

// worker は client/dist-smoke を Bun から静的配信する。古い成果物で通らないよう、毎回ここで作り直す。
async function buildSmokeBundle(): Promise<void> {
  await build({
    root: CLIENT_ROOT,
    configFile: fileURLToPath(new URL("../../vite.smoke.config.ts", import.meta.url)),
    mode: "production",
    logLevel: "error",
  });
}

export default async function globalSetup(): Promise<() => Promise<void>> {
  // --ui と watch はロックを持ち続けて他の smoke を止めてしまうので、取らない。
  if (holdsSession()) {
    await buildSmokeBundle();
    return async () => {};
  }

  const abort = new AbortController();
  const onSignal = () => abort.abort();
  process.once("SIGINT", onSignal);
  process.once("SIGTERM", onSignal);
  try {
    const release = await acquireSmokeLock({ signal: abort.signal });
    try {
      await buildSmokeBundle();
    } catch (error) {
      await release();
      throw error;
    }
    return release;
  } finally {
    process.off("SIGINT", onSignal);
    process.off("SIGTERM", onSignal);
  }
}
