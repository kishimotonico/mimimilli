// 作品の選択が集中モードの層を閉じるときの履歴（ADR-0031・ADR-0045）。
import { describe, expect, it } from "vitest";
import { createStore } from "jotai";
import { layerAtom, openFocusModeAtom } from "../../src/entities/navigation/model/appRouteStore";
import { selectLibraryWorksAtom } from "../../src/entities/library/model/navigationActions";
import { libraryRouteAtom } from "../../src/entities/library/model/navigationAtoms";
import { singleWorkSelection } from "../../src/entities/library/workSelection";
import { clearPendingOps, pendingWrites } from "../helpers/route";

describe("集中モードの層と履歴", () => {
  it("層が開いている間に選択が1件に決まると、層は閉じて履歴は置き換わり、戻っても集中モードは開き直さない", () => {
    const store = createStore();
    store.set(openFocusModeAtom);
    expect(store.get(layerAtom)).not.toBeNull();

    store.set(selectLibraryWorksAtom, singleWorkSelection("a"));

    expect(store.get(layerAtom)).toBeNull();
    expect(store.get(libraryRouteAtom).selectedWorkId).toBe("a");
    // 集中モードを開いた push のエントリーを置き換えるので、戻ると集中モードを開く前に戻る
    expect(pendingWrites(store)).toEqual(["push", "replace"]);
  });

  it("層が開いていなければ、未選択から1件の選択は履歴を積む", () => {
    const store = createStore();
    clearPendingOps(store);

    store.set(selectLibraryWorksAtom, singleWorkSelection("a"));

    expect(pendingWrites(store)).toEqual(["push"]);
  });
});
