// 実HTTPで、本文サイズ上限の超過が413になり、上限内の本文は通常どおり処理されることを検証する。
import assert from "node:assert/strict";
import net from "node:net";
import { test, type TestContext } from "node:test";
import { SERVER_MAX_REQUEST_BODY_BYTES } from "../../src/serve.ts";
import { serveFixtureTransport } from "./helpers.ts";

function postRegister(baseUrl: string, body: BodyInit): Promise<Response> {
  return fetch(`${baseUrl}/api/scan/candidates/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });
}

/** 本文を送らずヘッダーだけで宣言する。本文を送り切る前にサーバーが閉じると、Windows では RST で応答を読めない */
function declaredStatusLine(port: number, contentLength: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = net.connect(port, "127.0.0.1");
    let received = "";
    socket.on("connect", () => {
      socket.write(
        `POST /api/scan/candidates/register HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Type: application/json\r\nContent-Length: ${contentLength}\r\n\r\n`,
      );
    });
    socket.on("data", (chunk) => {
      received += chunk.toString();
      if (received.includes("\r\n")) {
        socket.destroy();
        resolve(received.split("\r\n")[0]!);
      }
    });
    socket.on("error", reject);
    socket.on("close", () => resolve(received.split("\r\n")[0] ?? ""));
  });
}

test("上限を超える本文の宣言は413になる", async (t: TestContext) => {
  const { server } = serveFixtureTransport();
  t.after(() => server.stop(true));

  const statusLine = await declaredStatusLine(server.port!, SERVER_MAX_REQUEST_BODY_BYTES + 1);

  assert.match(statusLine, /^HTTP\/1\.1 413 /);
});

test("上限内の本文はルートの検証まで届く", async (t: TestContext) => {
  const { server, baseUrl } = serveFixtureTransport();
  t.after(() => server.stop(true));

  const res = await postRegister(
    baseUrl,
    JSON.stringify({ paths: [], apply: { title: true, cover: true, tags: true, url: true } }),
  );

  assert.equal(res.status, 400);
});
