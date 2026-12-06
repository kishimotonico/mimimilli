// 作品情報ファイルの書き込みロックを待って取れなかったときは、型付きのドメインエラー（409 conflict）になる。
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { spyOn } from "bun:test";
import { emptyMetaDlsiteState, META_FILE_NAME, type MetaFile } from "@mimimilli/shared";
import { MetaLockTimeoutError } from "../../src/errors.ts";
import { writeMetaFile } from "../../src/adapters/real/meta.ts";
import { makeTestDirectory } from "../helpers/testDirectory.ts";

const meta: MetaFile = {
  formatVersion: 1,
  id: "00000000-0000-4000-8000-000000000001",
  title: "作品",
  urls: [],
  tags: [],
  coverImage: null,
  playlists: [],
  defaultPlaylistId: null,
  dlsite: emptyMetaDlsiteState(),
};

test("ロックを待っても取れなければ MetaLockTimeoutError を投げる", (t) => {
  const directory = makeTestDirectory("meta-lock-timeout");
  const folder = join(directory.path, "work");
  mkdirSync(folder, { recursive: true });
  const metaPath = join(folder, META_FILE_NAME);
  writeFileSync(join(folder, `.${META_FILE_NAME}.lock`), "");
  // 待ち時間（5秒）を実時間で待たず、最初の1回だけ現在時刻を返して2回目から先へ進める
  const realNow = Date.now();
  let calls = 0;
  const now = spyOn(Date, "now").mockImplementation(() => realNow + (calls++ === 0 ? 0 : 6_000));
  t.after(() => now.mockRestore());

  assert.throws(
    () => writeMetaFile(metaPath, meta),
    (error) => {
      assert.ok(error instanceof MetaLockTimeoutError);
      assert.equal(error.code, "conflict");
      assert.doesNotMatch(error.message, new RegExp(META_FILE_NAME));
      return true;
    },
  );
});
