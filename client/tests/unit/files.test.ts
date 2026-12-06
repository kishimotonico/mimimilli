import { describe, it, expect } from "vitest";
import {
  classifyFile,
  sortEntries,
  summarizeKinds,
  joinPath,
  rootLabel,
  type FsEntry,
} from "../../src/features/files/model/types";
import { buildFsEntry } from "../helpers/builders";

function file(name: string, fileType = "file", size = 100): FsEntry {
  return buildFsEntry({
    path: `root/${name}`,
    size,
    fileType,
    mediaKind: fileType === "file" ? "other" : (fileType as FsEntry["mediaKind"]),
  });
}
function dir(name: string, childCount = 0): FsEntry {
  return buildFsEntry({
    path: `root/${name}`,
    isDir: true,
    size: 0,
    fileType: "dir",
    childCount,
    mediaKind: null,
    preview: null,
  });
}

describe("classifyFile", () => {
  it("uses the server-provided mediaKind", () => {
    expect(classifyFile(file("a.bin", "audio"))).toBe("audio");
    expect(classifyFile(file("a.bin", "image"))).toBe("image");
  });

  it("does not infer a kind from the extension", () => {
    expect(classifyFile(file("cover.JPG", "file"))).toBe("other");
    expect(classifyFile(file("script.txt", "file"))).toBe("other");
    expect(classifyFile(file("clip.webm", "other"))).toBe("other");
  });

  it("classifies directories as dir", () => {
    expect(classifyFile(dir("特典"))).toBe("dir");
  });
});

describe("sortEntries", () => {
  it("puts directories first, then natural-sorts names", () => {
    const entries = [file("track10.mp3"), file("track2.mp3"), dir("zsub"), dir("asub")];
    expect(sortEntries(entries).map((e) => e.name)).toEqual([
      "asub",
      "zsub",
      "track2.mp3",
      "track10.mp3",
    ]);
  });

  it("does not mutate the input array", () => {
    const entries = [file("b"), file("a")];
    sortEntries(entries);
    expect(entries.map((e) => e.name)).toEqual(["b", "a"]);
  });
});

describe("summarizeKinds", () => {
  it("counts entries grouped by kind in a stable order", () => {
    const entries = [
      file("a.mp3", "audio"),
      file("b.mp3", "audio"),
      file("c.png", "image"),
      dir("sub", 3),
    ];
    expect(summarizeKinds(entries)).toEqual([
      { kind: "dir", count: 1 },
      { kind: "audio", count: 2 },
      { kind: "image", count: 1 },
    ]);
  });
});

describe("path helpers", () => {
  const root = "/mock/library";

  it("joinPath joins segments under the root", () => {
    expect(joinPath(root, ["_未整理", "download"])).toBe("/mock/library/_未整理/download");
    expect(joinPath(root, [])).toBe(root);
    expect(joinPath(root + "/", ["asmr"])).toBe("/mock/library/asmr");
  });

  it("rootLabel returns the last segment", () => {
    expect(rootLabel("/mock/library")).toBe("library");
    expect(rootLabel("/")).toBe("/");
  });

  it("handles Windows absolute paths without changing separators", () => {
    const windowsRoot = "C:\\Users\\nico\\Music";
    const windowsPath = "C:\\Users\\nico\\Music\\ASMR\\RJ123456";
    expect(joinPath(windowsRoot, ["ASMR", "RJ123456"])).toBe(windowsPath);
    expect(rootLabel(windowsRoot)).toBe("Music");
  });

  it("handles a Windows drive root explicitly", () => {
    expect(joinPath("D:\\", ["library", "work"])).toBe("D:\\library\\work");
    expect(joinPath("D:\\", [])).toBe("D:\\");
  });
});
