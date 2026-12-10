import { holdsSession } from "../../../scripts/lib/smokeSession.mjs";
import { acquireSmokeLock } from "./smokeLock.ts";

export default async function globalSetup(): Promise<() => Promise<void>> {
  // --ui と watch はロックを持ち続けて他の smoke を止めてしまうので、取らない。
  if (holdsSession()) return async () => {};

  const abort = new AbortController();
  const onSignal = () => abort.abort();
  process.once("SIGINT", onSignal);
  process.once("SIGTERM", onSignal);
  try {
    return await acquireSmokeLock({ signal: abort.signal });
  } finally {
    process.off("SIGINT", onSignal);
    process.off("SIGTERM", onSignal);
  }
}
