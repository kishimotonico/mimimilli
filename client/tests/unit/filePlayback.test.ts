import { describe, expect, it } from "vitest";
import { workspacePath, type FsEntry } from "@mimimilli/shared";
import { buildFolderAudioQueue } from "../../src/features/files/model/filePlayback";
import { buildFsEntry } from "../helpers/builders";

function entry(name: string, overrides: Partial<FsEntry> = {}): FsEntry {
  return buildFsEntry({
    name,
    path: `root/${name}`,
    fileType: name.split(".").pop() ?? "",
    size: 1000,
    ...overrides,
  });
}

describe("buildFolderAudioQueue", () => {
  const folder = [
    entry("02_b.wav"),
    entry("folder", {
      isDir: true,
      fileType: "dir",
      path: workspacePath("root/folder"),
      mediaKind: null,
      preview: null,
    }),
    entry("01_a.mp3"),
    entry("cover.jpg", { fileType: "jpg", mediaKind: "image" }),
    entry("03_c.flac"),
  ];

  it("表示順（ディレクトリ除外・名前昇順）で音声のみキュー化する", () => {
    const { files } = buildFolderAudioQueue(folder, entry("02_b.wav"));
    expect(files.map((file) => file.title)).toEqual(["01_a.mp3", "02_b.wav", "03_c.flac"]);
  });

  it("開始エントリのインデックスを返す", () => {
    const start = entry("03_c.flac");
    const { startIndex } = buildFolderAudioQueue(folder, start);
    expect(startIndex).toBe(2);
  });

  it("音声以外を指定した場合は空キュー", () => {
    const { files, startIndex } = buildFolderAudioQueue(
      folder,
      entry("cover.jpg", { fileType: "jpg", mediaKind: "image" }),
    );
    expect(files).toEqual([]);
    expect(startIndex).toBe(0);
  });

  it("サブフォルダ内のファイルは含めない（呼び出し側が同一階層のみ渡す前提）", () => {
    const shallow = [entry("a.mp3"), entry("b.mp3")];
    const { files } = buildFolderAudioQueue(shallow, entry("b.mp3"));
    expect(files).toHaveLength(2);
  });
});
