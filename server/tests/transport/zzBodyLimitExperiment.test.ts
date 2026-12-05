import { test } from "node:test";
import net from "node:net";
import { SERVER_MAX_REQUEST_BODY_BYTES as LIMIT } from "../../src/serve.ts";
import { serveFixtureTransport } from "./helpers.ts";

async function tryFetch(label: string, baseUrl: string, body: BodyInit) {
  try {
    const res = await fetch(`${baseUrl}/api/scan/candidates/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
    });
    console.log(`EXP ${label}: status=${res.status}`);
  } catch (e) {
    console.log(`EXP ${label}: error=${(e as { code?: string }).code ?? e}`);
  }
}

function rawHeaderOnly(port: number, contentLength: number): Promise<string> {
  return new Promise((resolve) => {
    const sock = net.connect(port, "127.0.0.1");
    let data = "";
    sock.on("connect", () =>
      sock.write(
        `POST /api/scan/candidates/register HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\nContent-Length: ${contentLength}\r\n\r\n`,
      ),
    );
    sock.on("data", (d) => (data += d.toString()));
    sock.on("error", (e) =>
      resolve(`error=${(e as { code?: string }).code}; data=${data.split("\r\n")[0]}`),
    );
    sock.on("close", () => resolve(`closed; data=${data.split("\r\n")[0]}`));
    setTimeout(() => {
      sock.destroy();
    }, 3000);
  });
}

test("EXP body limit", async (t) => {
  const { server, baseUrl } = serveFixtureTransport();
  t.after(() => server.stop(true));
  console.log(`EXP platform=${process.platform}`);
  console.log(`EXP raw header-only limit+1: ${await rawHeaderOnly(server.port!, LIMIT + 1)}`);
  for (let i = 0; i < 3; i++) {
    await tryFetch(`string limit+1 #${i}`, baseUrl, "x".repeat(LIMIT + 1));
  }
  await tryFetch("buffer limit+1", baseUrl, Buffer.alloc(LIMIT + 1, 120));
  await tryFetch("buffer limit+1KiB", baseUrl, Buffer.alloc(LIMIT + 1024, 120));
  await tryFetch("buffer limit+1MiB", baseUrl, Buffer.alloc(LIMIT + 1024 * 1024, 120));
  await tryFetch(
    "stream limit+1 chunked",
    baseUrl,
    new ReadableStream({
      start(c) {
        c.enqueue(Buffer.alloc(LIMIT + 1, 120));
        c.close();
      },
    }) as unknown as BodyInit,
  );
  await tryFetch("buffer limit exactly", baseUrl, Buffer.alloc(LIMIT, 120));
});
