import { pendingWrites } from "../helpers/route";
import { afterEach, describe, expect, it } from "vitest";
import { createStore } from "jotai";
import { workspacePath } from "@mimimilli/shared";
import {
  appRouteCodec,
  createInitialAppRoute,
  type AppRoute,
} from "../../src/entities/navigation/model/appRoute";
import { appRouteAtom, setAppModeAtom } from "../../src/entities/navigation/model/appRouteStore";
import { libraryRouteAtom } from "../../src/entities/library/model/navigationAtoms";
import {
  filesRelPathAtom,
  openPathInFilesAtom,
} from "../../src/entities/file-system/model/navigationAtoms";
import { workPageIdAtom } from "../../src/entities/work/model/navigationAtoms";
import { nts } from "../helpers/tag";

const BASE_ROUTE = createInitialAppRoute();

const initialUrl = `${window.location.pathname}${window.location.search}`;

afterEach(() => {
  history.replaceState(null, "", initialUrl);
});

const filteredLibrary: AppRoute = {
  ...BASE_ROUTE,
  library: { ...BASE_ROUTE.library, selectedTags: nts(["cv/藤田茜"]), q: "朗読" },
};

describe("appRouteCodec", () => {
  it("URLは表示中の画面の部分だけを表す", () => {
    const route: AppRoute = {
      ...filteredLibrary,
      mode: "files",
      files: { relPath: ["dlsite"], selectedRelPath: null },
    };

    expect(appRouteCodec.serialize(route).url).toBe("/files/dlsite");
    expect(appRouteCodec.serialize(filteredLibrary).url).toBe(
      "/library/all?tags=cv%2F%E8%97%A4%E7%94%B0%E8%8C%9C&q=%E6%9C%97%E8%AA%AD",
    );
  });

  it("URLの適用は他の画面の状態を現在のrouteから保つ", () => {
    const next = appRouteCodec.parse("/files/dlsite", undefined).apply(filteredLibrary);

    expect(next.mode).toBe("files");
    expect(next.files).toEqual({ relPath: ["dlsite"], selectedRelPath: null });
    expect(next.library).toBe(filteredLibrary.library);
  });

  it("作品ページIDは作品ページの画面だけが持つ", () => {
    const detail = appRouteCodec.parse("/work/RJ01", undefined).apply(BASE_ROUTE);
    expect(detail).toMatchObject({ mode: "workPage", workId: "RJ01" });

    const back = appRouteCodec.parse("/library/all", undefined).apply(detail);
    expect("workId" in back).toBe(false);
  });
});

describe("appRouteAtom と派生atom", () => {
  it("ストア生成時のURLから全項目の初期値を決める", () => {
    history.replaceState(null, "", "/library/all?tags=cv%2F%E8%97%A4%E7%94%B0%E8%8C%9C&q=abc");
    const store = createStore();

    expect(store.get(libraryRouteAtom).selectedTags).toEqual(["cv/藤田茜"]);
    expect(store.get(libraryRouteAtom).q).toBe("abc");
    expect(store.get(workPageIdAtom)).toBeNull();
  });

  it("画面を切り替えてもLibraryとFilesの状態を保つ", () => {
    history.replaceState(null, "", "/files/dlsite");
    const store = createStore();

    store.set(setAppModeAtom, "library");
    store.set(setAppModeAtom, "files");

    expect(store.get(filesRelPathAtom)).toEqual(["dlsite"]);
    expect(store.get(appRouteAtom).mode).toBe("files");
  });
});

describe("複数の項目を変える操作は1回の遷移になる", () => {
  it("「Filesで開く」はFiles表示中でもpushになる", () => {
    history.replaceState(null, "", "/files/dlsite");
    const store = createStore();

    store.set(openPathInFilesAtom, { path: workspacePath("other/a.mp3") });

    expect(store.get(filesRelPathAtom)).toEqual(["other"]);
    expect(pendingWrites(store)).toEqual(["push"]);
  });
});
