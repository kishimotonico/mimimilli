import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { buildDefaultTracks, findCoverImage } from "../../src/adapters/real/scanAudio.ts";
import { makeTestDirectory } from "../helpers/testDirectory.ts";

function touch(root: string, files: string[]): void {
  for (const file of files) {
    const full = join(root, file);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, "");
  }
}

function tracksOf(files: string[]): string[] {
  const directory = makeTestDirectory("scan-audio");
  touch(directory.path, files);
  return buildDefaultTracks(directory.path).map((track) => track.file);
}

test("buildDefaultTracks: 直下の音声を名前の自然順に並べる（2 は 10 より前）", () => {
  assert.deepEqual(tracksOf(["10.wav", "2.wav", "1.wav", "note.txt"]), [
    "1.wav",
    "2.wav",
    "10.wav",
  ]);
});

test("buildDefaultTracks: 直下に音声があれば、サブフォルダーの音声は含めない", () => {
  assert.deepEqual(tracksOf(["a.wav", "sub/b.wav", "sub/c.wav"]), ["a.wav"]);
});

test("buildDefaultTracks: 直下に音声が無ければ、入れ子を含めた音声の数が最多のサブフォルダーを使う", () => {
  assert.deepEqual(tracksOf(["few/a.wav", "many/x/1.wav", "many/x/2.wav", "many/3.wav"]), [
    "many/3.wav",
    "many/x/1.wav",
    "many/x/2.wav",
  ]);
});

test("buildDefaultTracks: サブフォルダーの音声数が同じなら、名前の自然順で先のものを使う", () => {
  assert.deepEqual(tracksOf(["disc10/a.wav", "disc2/a.wav"]), ["disc2/a.wav"]);
  assert.deepEqual(tracksOf(["b/a.wav", "a/a.wav"]), ["a/a.wav"]);
});

test("buildDefaultTracks: 音声が無ければ空で、タイトルは拡張子を除いた名前", () => {
  assert.deepEqual(tracksOf(["readme.txt"]), []);
  const directory = makeTestDirectory("scan-audio-title");
  touch(directory.path, ["01 intro.mp3"]);
  const [track] = buildDefaultTracks(directory.path);
  assert.equal(track?.title, "01 intro");
});

test("findCoverImage: cover・jacket を含む名前を大文字小文字無視で優先し、無ければ先頭の画像", () => {
  const withJacket = makeTestDirectory("scan-cover-a");
  touch(withJacket.path, ["a.jpg", "z_JACKET.png", "b.png"]);
  assert.equal(findCoverImage(withJacket.path), "z_JACKET.png");

  const plain = makeTestDirectory("scan-cover-b");
  touch(plain.path, ["img10.png", "img2.png", "x.txt"]);
  assert.equal(findCoverImage(plain.path), "img2.png");

  const none = makeTestDirectory("scan-cover-c");
  touch(none.path, ["a.wav"]);
  assert.equal(findCoverImage(none.path), null);
});
