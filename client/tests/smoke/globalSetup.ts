import { holdsSession } from "../../../scripts/lib/smokeSession.mjs";
import { buildSmokeOnce, startSmokeWatch } from "./smokeBuild.ts";
import { acquireSmokeLock } from "./smokeLock.ts";

export default async function globalSetup(): Promise<() => Promise<void>> {
  // --ui と watch はロックを持ち続けて他の smoke を止めてしまうので、取らない。
  // 通常の smoke の出力先（dist-smoke）を壊さないよう、別の出力先で watch ビルドを常駐させる。
  if (holdsSession()) return startSmokeWatch();

  const abort = new AbortController();
  const onSignal = () => abort.abort();
  process.once("SIGINT", onSignal);
  process.once("SIGTERM", onSignal);
  try {
    const release = await acquireSmokeLock({ signal: abort.signal });
    try {
      await buildSmokeOnce();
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
