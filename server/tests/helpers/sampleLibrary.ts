// テスト・スモーク用のサンプルライブラリ生成。
// 有効な PCM WAV（既知の再生時間）を生成するため、duration プローブの検証にも使える。
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { emptyMetaDlsiteState } from "@mimimilli/shared";
import { appendSuppressedError } from "../../src/lib/suppressedError.ts";

/** 指定秒数の有効な 8kHz mono PCM WAV を生成する */
export function writeWav(path: string, seconds: number): void {
  const rate = 8000;
  const n = Math.round(rate * seconds);
  const buf = Buffer.alloc(44 + n * 2);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + n * 2, 4);
  buf.write("WAVEfmt ", 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    buf.writeInt16LE(Math.round(Math.sin(i / 20) * 8000), 44 + i * 2);
  }
  writeFileSync(path, buf);
}

/** Sharp で寸法計測できる本物の 6x4 JPEG（cover_width/height の検証にも使える）。 */
export const SAMPLE_COVER_JPEG_BASE64 =
  "/9j/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAAEAAYDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAP/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAABv/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AJAB58//2Q==";

/** 作品ルートに本物のカバー画像（6x4 JPEG）を書き出す。 */
export function writeSampleCover(path: string): void {
  writeFileSync(path, Buffer.from(SAMPLE_COVER_JPEG_BASE64, "base64"));
}

export interface TestResourceScope {
  own<T extends { close(): void | Promise<void> }>(resource: T): T;
  ownFn<T>(resource: T, close: (resource: T) => void | Promise<void>): T;
  cleanup(): Promise<void>;
}

async function runClosersSafely(
  closers: Array<() => void | Promise<void>>,
): Promise<unknown | undefined> {
  let primaryError: unknown;
  for (let index = closers.length - 1; index >= 0; index -= 1) {
    try {
      await closers[index]!();
    } catch (error) {
      if (primaryError === undefined) {
        primaryError = error;
      } else {
        appendSuppressedError(primaryError, error);
      }
    }
  }
  return primaryError;
}

export function makeTestScope(): TestResourceScope {
  const closers: Array<() => void | Promise<void>> = [];
  return {
    own<T extends { close(): void | Promise<void> }>(resource: T): T {
      closers.push(() => resource.close());
      return resource;
    },
    ownFn<T>(resource: T, close: (resource: T) => void | Promise<void>): T {
      closers.push(() => close(resource));
      return resource;
    },
    async cleanup(): Promise<void> {
      const primaryError = await runClosersSafely(closers);
      if (primaryError !== undefined) {
        throw primaryError;
      }
    },
  };
}

export interface TestDirectory extends TestResourceScope {
  path: string;
}

const liveTestDirectories = new Set<string>();

/** cleanup されなかったテスト用ディレクトリを消す。preload の afterAll がプロセス終了時に呼ぶ。 */
export function removeLeakedTestDirectories(): void {
  for (const path of liveTestDirectories) rmSync(path, { recursive: true, force: true });
  liveTestDirectories.clear();
}

/**
 * os.tmpdir() 配下にテスト専用ディレクトリを作る。
 * cleanup() を呼ばなくてもプロセス終了時に preload が消す。資源を閉じる順序が要るときだけ cleanup() を使う。
 */
export function makeTestDirectory(name: string): TestDirectory {
  const path = mkdtempSync(join(tmpdir(), `mimimilli-${name}-`));
  liveTestDirectories.add(path);
  const scope = makeTestScope();
  scope.ownFn(path, (target) => {
    rmSync(target, { recursive: true, force: true });
    liveTestDirectories.delete(target);
  });
  return {
    path,
    own: scope.own.bind(scope),
    ownFn: scope.ownFn.bind(scope),
    cleanup: scope.cleanup.bind(scope),
  };
}

export interface SampleLibrary extends TestDirectory {
  baseDir: string;
  root: string;
  /** 既存メタを持つ作品の ID */
  existingWorkId: string;
}

/**
 * サンプルライブラリをテスト専用の一時ディレクトリに作る。
 * - dlsite/RJ900001_テスト作品/  … メタなし（自動生成対象）。mp3/ サブフォルダー + cover.jpg
 * - dlsite/RJ900002_既存メタ/    … mimimilli.json あり。トラック1本欠損（status: error になる）
 */
export function makeSampleLibrary(): SampleLibrary {
  const directory = makeTestDirectory("sample-library");
  const baseDir = directory.path;
  const root = join(baseDir, "lib");

  const work1 = join(root, "dlsite", "RJ900001_テスト作品");
  const work2 = join(root, "dlsite", "RJ900002_既存メタ");
  mkdirSync(join(work1, "mp3"), { recursive: true });
  mkdirSync(work2, { recursive: true });

  writeWav(join(work1, "mp3", "01_intro.wav"), 2);
  writeWav(join(work1, "mp3", "02_main.wav"), 3);
  writeWav(join(work2, "track.wav"), 1);
  writeSampleCover(join(work1, "cover.jpg"));

  const existingWorkId = "11111111-1111-4111-8111-111111111111";
  const existingPlaylistId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const existingTrackId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const missingTrackId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  writeFileSync(
    join(work2, "mimimilli.json"),
    JSON.stringify(
      {
        formatVersion: 1,
        id: existingWorkId,
        title: "既存メタの作品",
        tags: ["cv/水瀬なずな", "サークル/夜想曲", "バイノーラル"],
        playlists: [
          {
            id: existingPlaylistId,
            name: "default",
            tracks: [
              { id: existingTrackId, title: "本編", file: "track.wav" },
              { id: missingTrackId, title: "欠損", file: "missing.wav" },
            ],
          },
        ],
        defaultPlaylistId: existingPlaylistId,
        dlsite: { ...emptyMetaDlsiteState(), rjCode: "RJ900002" },
      },
      null,
      2,
    ),
  );

  return {
    path: baseDir,
    baseDir,
    root,
    existingWorkId,
    own: directory.own.bind(directory),
    ownFn: directory.ownFn.bind(directory),
    cleanup: directory.cleanup.bind(directory),
  };
}
