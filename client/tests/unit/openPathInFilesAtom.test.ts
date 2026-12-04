// openPathInFilesAtom は要対応タブ（root相対パス）とエラー作品のwork.physicalPath
// （絶対パス）の両方から呼ばれる。絶対パスがroot相対へ正しく変換されることを固定する
// （work.physicalPathを素通ししてroot名が二重に混入するバグの回帰防止）。
import { describe, expect, it } from "vitest";
import { createStore } from "jotai";
import { workspacePath } from "@mimimilli/shared";
import {
  filesRelPathAtom,
  filesSelectedPathAtom,
  openPathInFilesAtom,
  openWorkInFilesAtom,
} from "../../src/entities/file-system/model/navigationAtoms";
import { appModeAtom } from "../../src/entities/navigation/model/appRouteStore";

describe("openWorkInFilesAtom", () => {
  it("作品フォルダー自身をカレントにし、選択は空にする", () => {
    const store = createStore();
    store.set(openWorkInFilesAtom, {
      relativePath: workspacePath("dlsite/夜想曲スタジオ/RJ501010_朗読劇"),
      status: "ok",
      placementKind: "folder",
    });

    expect(store.get(appModeAtom)).toBe("files");
    expect(store.get(filesRelPathAtom)).toEqual(["dlsite", "夜想曲スタジオ", "RJ501010_朗読劇"]);
    expect(store.get(filesSelectedPathAtom)).toBeNull();
  });

  it("単一ファイルの作品は親フォルダーでそのファイルを選ぶ", () => {
    const store = createStore();
    store.set(openWorkInFilesAtom, {
      relativePath: workspacePath("dlsite/a/track.wav"),
      status: "ok",
      placementKind: "audio-file",
    });

    expect(store.get(filesRelPathAtom)).toEqual(["dlsite", "a"]);
    expect(store.get(filesSelectedPathAtom)).toBe("dlsite/a/track.wav");
  });

  it("missingの作品は親フォルダーで作品の場所を選ぶ", () => {
    const store = createStore();
    store.set(openWorkInFilesAtom, {
      relativePath: workspacePath("dlsite/a/RJ1"),
      status: "missing",
      placementKind: "folder",
    });

    expect(store.get(filesRelPathAtom)).toEqual(["dlsite", "a"]);
    expect(store.get(filesSelectedPathAtom)).toBe("dlsite/a/RJ1");
  });
});

describe("openPathInFilesAtom", () => {
  it("絶対パス（work.physicalPath相当）をrootで剥がしたroot相対パスへ変換する", () => {
    const store = createStore();
    store.set(openPathInFilesAtom, {
      path: "/library/dlsite/夜想曲スタジオ/RJ501010_朗読劇",
      root: "/library",
    });

    expect(store.get(appModeAtom)).toBe("files");
    expect(store.get(filesRelPathAtom)).toEqual(["dlsite", "夜想曲スタジオ"]);
    expect(store.get(filesSelectedPathAtom)).toBe("dlsite/夜想曲スタジオ/RJ501010_朗読劇");
  });

  it("すでにroot相対なパス（要対応タブ由来）はそのまま扱う", () => {
    const store = createStore();
    store.set(openPathInFilesAtom, {
      path: "dlsite/夜想曲スタジオ/RJ501010_朗読劇",
      root: "/library",
    });

    expect(store.get(filesRelPathAtom)).toEqual(["dlsite", "夜想曲スタジオ"]);
    expect(store.get(filesSelectedPathAtom)).toBe("dlsite/夜想曲スタジオ/RJ501010_朗読劇");
  });
});
