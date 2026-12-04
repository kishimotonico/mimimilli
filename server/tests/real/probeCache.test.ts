// probeDurationSec のキャッシュ方針: 読めなかった失敗（OSのエラーコード）は焼き付けず、
// 形式として解析できなかった失敗だけを非対応としてキャッシュする。
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fetchProbeCache, isOsError, probeDurationSec } from "../../src/adapters/real/probe.ts";
import { openDb } from "../../src/adapters/real/db.ts";
import { writeWav } from "../helpers/sampleLibrary.ts";
import { makeTestDirectory } from "../helpers/testDirectory.ts";

function setup(t: { after: (fn: () => void) => void }, name: string) {
  const directory = makeTestDirectory(name);
  const db = openDb({ kind: "memory" });
  t.after(() => {
    db.close();
    directory.cleanup();
  });
  return { db, dir: directory.path };
}

test("OSのエラーコードを持つ読み込み失敗はキャッシュに書かず、次の計測で再生時間を得る", async (t) => {
  const { db, dir } = setup(t, "probe-cache-transient");
  // ディレクトリは stat できるが読むと EISDIR になる
  const path = join(dir, "track.wav");
  mkdirSync(path);

  const first = await probeDurationSec(db.catalog, path, fetchProbeCache(db, [path]));
  assert.deepEqual(first, { kind: "unprobed" });
  assert.equal(fetchProbeCache(db, [path]).size, 0);

  rmSync(path, { recursive: true });
  writeWav(path, 2);
  const second = await probeDurationSec(db.catalog, path, fetchProbeCache(db, [path]));
  assert.equal(second.kind, "resolved");
  assert.equal(fetchProbeCache(db, [path]).get(path)?.durationSec !== null, true);
});

test("isOsError: errno か syscall を持つものだけがOSのエラー", () => {
  const sys = Object.assign(new Error("x"), { code: "EACCES", errno: -13, syscall: "open" });
  const internal = Object.assign(new RangeError("x"), { code: "ERR_OUT_OF_RANGE" });
  assert.equal(isOsError(sys), true);
  assert.equal(isOsError(internal), false);
  assert.equal(isOsError(new Error("x")), false);
  assert.equal(isOsError("x"), false);
});

test("形式として解析できないファイルは非対応としてキャッシュされ、計り直さない", async (t) => {
  const { db, dir } = setup(t, "probe-cache-unsupported");
  const path = join(dir, "broken.wav");
  writeFileSync(path, Buffer.from("not audio data at all"));

  const first = await probeDurationSec(db.catalog, path, fetchProbeCache(db, [path]));
  assert.deepEqual(first, { kind: "unsupported" });
  const cache = fetchProbeCache(db, [path]);
  assert.equal(cache.get(path)?.durationSec, null);

  const second = await probeDurationSec(db.catalog, path, cache);
  assert.deepEqual(second, { kind: "unsupported" });
});
