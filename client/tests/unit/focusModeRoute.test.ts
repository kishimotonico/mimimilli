import { EMPTY_QUERY } from "@mimimilli/shared";
import { defaultSmartFolders } from "../helpers/smartFolders";
import { queryOf, tagTerm, tagsQuery } from "../helpers/queries";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createStore } from "jotai";
import {
  appRouteAtom,
  appRouteStore,
  closeLayerAtom,
  leaveMissingWorkPageAtom,
  openFocusModeAtom,
  setAppModeAtom,
} from "../../src/entities/navigation/model/appRouteStore";
import {
  dropFilesSelectionOfAtom,
  openFilesDirAtom,
} from "../../src/features/files/model/filesNavigationActions";
import { openWorkPageAtom } from "../../src/entities/work/model/navigationActions";
import {
  addLibraryTagAtom,
  dropLibraryGroupAtom,
  normalizeLibraryFolderAtom,
  openLibraryTagAtom,
} from "../../src/entities/library/model/navigationActions";
import { appRouteCodec } from "../../src/entities/navigation/model/appRoute";
import {
  clearPendingOps,
  pendingWrites,
  seedAppMode,
  seedLibraryRoute,
  seedRoute,
} from "../helpers/route";
import { workspacePath } from "@mimimilli/shared";

afterEach(() => {
  vi.restoreAllMocks();
});

function openedStore(mode: Parameters<typeof seedAppMode>[1]) {
  const store = createStore();
  seedAppMode(store, mode);
  store.set(appRouteStore.sync.historyAvailabilityAtom, { canBack: true, canForward: false });
  seedRoute(store, (route) => ({ ...route, layer: { kind: "focus" } }));
  return store;
}

describe("集中モード（層）の遷移", () => {
  it("開くと履歴を1件積み、URL は下の画面のまま", () => {
    const store = createStore();
    seedAppMode(store, "files");
    store.set(openFocusModeAtom);

    expect(pendingWrites(store)).toEqual(["push"]);
    const route = store.get(appRouteAtom);
    expect(route.mode).toBe("files");
    expect(route.layer).toEqual({ kind: "focus" });
    expect(appRouteCodec.serialize(route).url).toBe("/files");
  });

  it("開いている層をもう一度開こうとしても何もしない", () => {
    const store = openedStore("library");
    store.set(openFocusModeAtom);
    expect(pendingWrites(store)).toEqual([]);
  });

  it("閉じると履歴を1件戻り、戻るが終わるまで続けて閉じても2件戻らない", () => {
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    const store = openedStore("library");
    store.set(closeLayerAtom);
    store.set(closeLayerAtom);

    expect(back).toHaveBeenCalledOnce();
    expect(pendingWrites(store)).toEqual([]);
  });

  it("戻るが終わって route が変われば、次に開いた層は同じように閉じられる", () => {
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    const store = openedStore("library");
    store.set(closeLayerAtom);
    seedRoute(store, (route) => ({ ...route, layer: null }));
    seedRoute(store, (route) => ({ ...route, layer: { kind: "focus" } }));
    store.set(closeLayerAtom);

    expect(back).toHaveBeenCalledTimes(2);
  });

  it("層から作品ページへ進むと、層のエントリーを置き換え、ファイルを抜ける", () => {
    const store = openedStore("files");
    store.set(openWorkPageAtom, "RJ01");

    expect(pendingWrites(store)).toEqual(["replace"]);
    expect(store.get(appRouteAtom)).toMatchObject({
      mode: "workPage",
      workId: "RJ01",
      layer: null,
    });
  });

  it("層からタグへ進むと、層のエントリーを置き換えて「すべて」＋タグへ移る", () => {
    const store = openedStore("files");
    store.set(openLibraryTagAtom, tagTerm("cv/藤田茜"));

    expect(pendingWrites(store)).toEqual(["replace"]);
    const route = store.get(appRouteAtom);
    expect(route).toMatchObject({ mode: "library", layer: null });
    expect(route.library.query).toEqual(tagsQuery(["cv/藤田茜"]));
  });

  it("層が閉じているときの画面遷移は、これまでどおり履歴を積む", () => {
    const store = createStore();
    seedAppMode(store, "library");
    store.set(openWorkPageAtom, "RJ01");
    expect(pendingWrites(store)).toEqual(["push"]);
  });

  it("開いている作品ページへの遷移は何もしない", () => {
    const store = createStore();
    seedAppMode(store, { workPage: "RJ01" });
    const before = store.get(appRouteAtom);
    store.set(openWorkPageAtom, "RJ01");
    expect(store.get(appRouteAtom)).toBe(before);
    expect(pendingWrites(store)).toEqual([]);
  });

  it("層が開いているあいだの画面切り替えも、層のエントリーを置き換える", () => {
    const store = openedStore("library");
    store.set(setAppModeAtom, "files");
    expect(pendingWrites(store)).toEqual(["replace"]);
    expect(store.get(appRouteAtom)).toMatchObject({ mode: "files", layer: null });
  });

  it("層からタグを Ctrl+クリックすると、層のエントリーを置き換えてチップを足す", () => {
    const store = openedStore("library");
    store.set(addLibraryTagAtom, EMPTY_QUERY, tagTerm("cv/藤田茜"), "all");

    expect(pendingWrites(store)).toEqual(["replace"]);
    const route = store.get(appRouteAtom);
    expect(route.layer).toBeNull();
    expect(route.library.query).toEqual(tagsQuery(["cv/藤田茜"]));
  });

  it("層から選択済みのタグを Ctrl+クリックしても、層を落として一覧へ移る", () => {
    const store = openedStore("library");
    seedLibraryRoute(store, { query: queryOf({ tags: ["cv/藤田茜"] }) });
    clearPendingOps(store);
    store.set(addLibraryTagAtom, EMPTY_QUERY, tagTerm("cv/藤田茜"), "all");

    expect(pendingWrites(store)).toEqual(["replace"]);
    const route = store.get(appRouteAtom);
    expect(route.layer).toBeNull();
    expect(route.library.query).toEqual(tagsQuery(["cv/藤田茜"]));
  });

  it("補正（グループ分けを変えた保存後・消えたフォルダーからの退避）は層を保ち、置き換える", () => {
    const store = openedStore("library");
    seedLibraryRoute(store, { folderId: "sf-x", group: "藤田茜" });
    clearPendingOps(store);

    store.set(dropLibraryGroupAtom, "sf-x");
    expect(store.get(appRouteAtom)).toMatchObject({ layer: { kind: "focus" } });
    expect(store.get(appRouteAtom).library.group).toBeNull();

    store.set(normalizeLibraryFolderAtom, defaultSmartFolders());
    expect(store.get(appRouteAtom)).toMatchObject({ layer: { kind: "focus" } });
    expect(store.get(appRouteAtom).library.folderId).toBe("all");
    expect(pendingWrites(store)).toEqual(["replace", "replace"]);
  });

  it("存在しない作品ページからの退避は、同じ作品のときだけ層を保って置き換える", () => {
    const store = openedStore({ workPage: "work-a" });
    clearPendingOps(store);

    store.set(leaveMissingWorkPageAtom, "work-b");
    expect(store.get(appRouteAtom)).toMatchObject({ mode: "workPage", workId: "work-a" });
    expect(pendingWrites(store)).toEqual([]);

    store.set(leaveMissingWorkPageAtom, "work-a");
    expect(store.get(appRouteAtom)).toMatchObject({
      mode: "library",
      layer: { kind: "focus" },
    });
    expect(pendingWrites(store)).toEqual(["replace"]);
  });

  it("ファイルの選択の解除は、選択が同じパスのときだけ層を保って置き換える", () => {
    const store = openedStore("files");
    seedRoute(store, (route) => ({
      ...route,
      files: { ...route.files, relPath: ["dlsite"], selectedRelPath: ["dlsite", "a.json"] },
    }));
    clearPendingOps(store);

    store.set(dropFilesSelectionOfAtom, workspacePath("dlsite/b.json"));
    expect(store.get(appRouteAtom).files.selectedRelPath).toEqual(["dlsite", "a.json"]);
    expect(pendingWrites(store)).toEqual([]);

    store.set(dropFilesSelectionOfAtom, workspacePath("dlsite/a.json"));
    expect(store.get(appRouteAtom).files.selectedRelPath).toBeNull();
    expect(store.get(appRouteAtom).layer).toEqual({ kind: "focus" });
    expect(pendingWrites(store)).toEqual(["replace"]);
  });

  it("画面へ進む操作は、遷移の中身によらず層を落として置き換える（ファイル内の操作を含む）", () => {
    const store = openedStore("files");
    store.set(openFilesDirAtom, workspacePath("dlsite"));

    expect(pendingWrites(store)).toEqual(["replace"]);
    expect(store.get(appRouteAtom).layer).toBeNull();
  });

  it("戻り先が無いときは、置き換えで層を外す", () => {
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    const store = openedStore("library");
    store.set(appRouteStore.sync.historyAvailabilityAtom, { canBack: false, canForward: false });
    store.set(closeLayerAtom);

    expect(back).not.toHaveBeenCalled();
    expect(pendingWrites(store)).toEqual(["replace"]);
    expect(store.get(appRouteAtom).layer).toBeNull();
  });
});
