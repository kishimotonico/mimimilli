// /media/workspace の検証型キャッシュ（ETag / Last-Modified / 304 / If-Range）。
import assert from "node:assert/strict";
import { utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { createApp } from "../helpers/testApp.ts";
import { createTestRealAdapter } from "../helpers/realAdapter.ts";
import { makeSampleLibrary } from "../helpers/sampleLibrary.ts";
import { configureRoot } from "../helpers/rootFolder.ts";

const URL_PATH = "/api/media/workspace?path=note.txt";

async function setup(t: TestContext) {
  const lib = makeSampleLibrary();
  t.after(lib.cleanup);
  const file = join(lib.root, "note.txt");
  writeFileSync(file, "0123456789");
  utimesSync(file, 1_700_000_000, 1_700_000_000);
  const adapter = lib.own(createTestRealAdapter({ database: { kind: "memory" } }));
  const app = createApp(adapter);
  await configureRoot(adapter, lib.root);
  return { app, file };
}

test("workspace media: 200にvalidatorとno-cacheが付く", async (t) => {
  const { app } = await setup(t);
  const res = await app.request(URL_PATH);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("etag") ?? "", /^"[0-9a-z]+-[0-9a-z]+"$/);
  assert.equal(res.headers.get("last-modified"), new Date(1_700_000_000_000).toUTCString());
  assert.equal(res.headers.get("cache-control"), "private, no-cache");
});

test("workspace media: If-None-Matchが一致すると304（Range付きでも）", async (t) => {
  const { app } = await setup(t);
  const etag = (await app.request(URL_PATH)).headers.get("etag")!;
  const res = await app.request(URL_PATH, {
    headers: { "If-None-Match": etag, Range: "bytes=0-3" },
  });
  assert.equal(res.status, 304);
  assert.equal(res.headers.get("etag"), etag);
  assert.equal((await res.arrayBuffer()).byteLength, 0);
});

test("workspace media: 端数ミリ秒のmtimeでもIf-Modified-Sinceだけで304になる", async (t) => {
  const { app, file } = await setup(t);
  utimesSync(file, 1_700_000_000.789, 1_700_000_000.789);
  const lastModified = (await app.request(URL_PATH)).headers.get("last-modified")!;
  const res = await app.request(URL_PATH, { headers: { "If-Modified-Since": lastModified } });
  assert.equal(res.status, 304);
});

test("workspace media: ファイルを書き換えるとETagが変わり200で再取得される", async (t) => {
  const { app, file } = await setup(t);
  const etag = (await app.request(URL_PATH)).headers.get("etag")!;
  writeFileSync(file, "abcdefghijklmn");
  const res = await app.request(URL_PATH, { headers: { "If-None-Match": etag } });
  assert.equal(res.status, 200);
  assert.notEqual(res.headers.get("etag"), etag);
  assert.equal(await res.text(), "abcdefghijklmn");
});

test("workspace media: If-Rangeが一致すれば206、不一致・日付形ならRangeを無視した200", async (t) => {
  const { app } = await setup(t);
  const first = await app.request(URL_PATH);
  const etag = first.headers.get("etag")!;
  const lastModified = first.headers.get("last-modified")!;

  const matched = await app.request(URL_PATH, {
    headers: { Range: "bytes=0-3", "If-Range": etag },
  });
  assert.equal(matched.status, 206);
  assert.equal(matched.headers.get("etag"), etag);

  for (const ifRange of ['"stale"', lastModified]) {
    const res = await app.request(URL_PATH, {
      headers: { Range: "bytes=0-3", "If-Range": ifRange },
    });
    assert.equal(res.status, 200);
    assert.equal(await res.text(), "0123456789");
  }
});
