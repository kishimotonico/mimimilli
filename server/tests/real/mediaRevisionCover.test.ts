// カバーの mediaRevision は、カバーの版と同じ生の mtimeMs を使う。同じミリ秒内の差し替えも検知する。
import assert from "node:assert/strict";
import { mkdirSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { emptyMetaDlsiteState, META_FILE_NAME, type MetaFile } from "@mimimilli/shared";
import { computeMediaRevision } from "../../src/adapters/real/fingerprint.ts";
import { makeTestDirectory } from "../helpers/testDirectory.ts";

const meta: MetaFile = {
  formatVersion: 1,
  id: "00000000-0000-4000-8000-000000000001",
  title: "作品",
  urls: [],
  tags: [],
  coverImage: "cover.jpg",
  playlists: [],
  defaultPlaylistId: null,
  dlsite: emptyMetaDlsiteState(),
};

test("カバーの mtime がミリ秒未満だけ違っても mediaRevision が変わる", (t) => {
  const directory = makeTestDirectory("media-revision-cover");
  t.after(() => directory.cleanup());
  const workDir = join(directory.path, "work");
  mkdirSync(workDir, { recursive: true });
  const coverPath = join(workDir, "cover.jpg");
  writeFileSync(coverPath, "cover");
  const metaPath = join(workDir, META_FILE_NAME);

  utimesSync(coverPath, 1_790_000_000.123_1, 1_790_000_000.123_1);
  const before = computeMediaRevision(metaPath, meta);
  utimesSync(coverPath, 1_790_000_000.123_9, 1_790_000_000.123_9);
  const after = computeMediaRevision(metaPath, meta);

  assert.notEqual(after, before);
});
