// スマートフォルダーのグループ分けが別のクライアントで変わったとき、前のグループ分けで作った作品の選択を捨てる（ADR-0045）。
import { describe, expect, it } from "vitest";
import { createStore } from "jotai";
import {
  normalizeLibraryFolderAtom,
  selectLibraryWorksAtom,
} from "../../src/entities/library/model/navigationActions";
import { libraryRouteAtom } from "../../src/entities/library/model/navigationAtoms";
import { singleWorkSelection, toggleWork } from "../../src/entities/library/workSelection";
import { seedLibraryRoute } from "../helpers/route";
import { buildSmartFolder } from "../helpers/smartFolders";

const folderWith = (prefix: string) =>
  buildSmartFolder({
    id: "sf-own",
    groupBy: { kind: "prefix", prefix },
    groupSort: "count-desc",
  });

describe("グループ分けが変わったときの保持した選択", () => {
  it("同じ値が両方で有効でも、別のグループ分けに替わったら捨てる", () => {
    const store = createStore();
    seedLibraryRoute(store, { folderId: "sf-own", group: "山田" });
    store.set(normalizeLibraryFolderAtom, [folderWith("circle")]);
    store.set(selectLibraryWorksAtom, toggleWork(singleWorkSelection("a"), "b"));
    expect(store.get(libraryRouteAtom).workSelection).not.toBeNull();

    store.set(normalizeLibraryFolderAtom, [folderWith("cv")]);

    expect(store.get(libraryRouteAtom)).toMatchObject({ group: "山田", workSelection: null });
  });

  it("グループ分けが変わらない一覧の取り直しでは、保持した選択を残す", () => {
    const store = createStore();
    seedLibraryRoute(store, { folderId: "sf-own", group: "山田" });
    store.set(normalizeLibraryFolderAtom, [folderWith("circle")]);
    store.set(selectLibraryWorksAtom, toggleWork(singleWorkSelection("a"), "b"));
    const selection = store.get(libraryRouteAtom).workSelection;

    store.set(normalizeLibraryFolderAtom, [folderWith("circle")]);

    expect(store.get(libraryRouteAtom).workSelection).toBe(selection);
  });
});
