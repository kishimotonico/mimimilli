import type { DataAdapter } from "./adapter/index.ts";
import { createApp, type App, type CreateAppOptions } from "./app.ts";

/** DLsite同期fetchの総期限(60s)+余裕。Bun既定の10sアイドル制限を上書きする。 */
export const SERVER_IDLE_TIMEOUT_SECONDS = 90;

/** 数万件規模の一括登録・編集の本文(1件あたり数百バイト)に十分な余裕を持たせた上限。Bun既定の128MiBは過大。 */
export const SERVER_MAX_REQUEST_BODY_BYTES = 64 * 1024 * 1024;

export type BunServer = ReturnType<typeof Bun.serve>;

export type ServeResult = {
  app: App;
  server: BunServer;
};

export type ServeOptions = {
  adapter: DataAdapter;
  port: number;
  /** 日の区切り。起動時に1回だけ読んだ値 */
  timeZone: string;
  appOptions?: Omit<CreateAppOptions, "timeZone">;
};

export function serveMimimilli(options: ServeOptions): ServeResult {
  const { adapter, port, timeZone, appOptions } = options;
  const app = createApp(adapter, { ...appOptions, timeZone });
  const server = Bun.serve({
    fetch: app.fetch,
    hostname: "127.0.0.1",
    port,
    idleTimeout: SERVER_IDLE_TIMEOUT_SECONDS,
    maxRequestBodySize: SERVER_MAX_REQUEST_BODY_BYTES,
  });
  return { app, server };
}
