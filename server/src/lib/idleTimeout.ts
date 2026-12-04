import type { Context } from "hono";
import { getBunServer } from "hono/bun";

/** Bunのidle timeoutは応答を返す前の長い処理やストリーミングにも適用されるため、リクエスト単位で無効化する。 */
export function disableIdleTimeout(c: Context): void {
  if (!c.env) return;
  const server = getBunServer(c) as { timeout?: (req: Request, seconds: number) => void };
  if (server.timeout) {
    server.timeout(c.req.raw, 0);
  }
}
