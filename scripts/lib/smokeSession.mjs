/**
 * --ui と watch は Playwright が起動したまま残るので、検証のロックも smoke のロックも記録も使わない。
 * pnpm test:smoke の verify.mjs と、smoke の globalSetup が同じ判定を使う。
 */
export function holdsSession(argv = process.argv, env = process.env) {
  return (
    argv.some((arg) => arg === "--ui" || arg.startsWith("--ui-")) || env.PWTEST_WATCH !== undefined
  );
}
