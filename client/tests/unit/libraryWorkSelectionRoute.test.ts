// 作品の選択を route が持つときの、アンカー・層・サーバーの結果による補正（ADR-0045）。
import { queryOf } from "../helpers/queries";
import { describe, expect, it } from "vitest";
import { createStore } from "jotai";
import { appRouteStore } from "../../src/entities/navigation/model/appRouteStore";
import type { AppRoute } from "../../src/entities/navigation/model/appRoute";
import { appRouteCodec } from "../../src/entities/navigation/model/appRoute";
import {
  extendWorkSelectionAtom,
  selectOnlyWorkAtom,
  toggleWorkSelectionAtom,
  workSelectionAtom,
} from "../../src/entities/library/model/workSelectionAtoms";
import { libraryRouteAtom } from "../../src/entities/library/model/navigationAtoms";
import { singleWorkSelection } from "../../src/entities/library/workSelection";

const order = ["a", "b", "c", "d"];
const idsOf = (store: ReturnType<typeof createStore>) =>
  [...store.get(workSelectionAtom).ids].sort();

describe("範囲選択のアンカー", () => {
  it("1件に戻るまで Ctrl+クリックで足し外ししても、アンカーは最後に触った作品のまま残り、Shift+クリックはそこから伸びる", () => {
    const store = createStore();
    store.set(selectOnlyWorkAtom, "a");
    store.set(toggleWorkSelectionAtom, "b");
    store.set(toggleWorkSelectionAtom, "b");
    expect(idsOf(store)).toEqual(["a"]);

    store.set(extendWorkSelectionAtom, order, "c");

    expect(idsOf(store)).toEqual(["b", "c"]);
  });

  it("0件に戻っても、アンカーは残る", () => {
    const store = createStore();
    store.set(selectOnlyWorkAtom, "a");
    store.set(toggleWorkSelectionAtom, "a");
    expect(idsOf(store)).toEqual([]);

    store.set(extendWorkSelectionAtom, order, "c");

    expect(idsOf(store)).toEqual(["a", "b", "c"]);
  });

  it("範囲（検索条件）が変わる遷移では、残したアンカーを捨てる", () => {
    const store = createStore();
    store.set(selectOnlyWorkAtom, "a");
    store.set(toggleWorkSelectionAtom, "b");
    store.set(toggleWorkSelectionAtom, "b");
    expect(store.get(libraryRouteAtom).workSelection).not.toBeNull();

    store.set(appRouteStore.navigateAtom, (route: AppRoute) => ({
      ...route,
      library: { ...route.library, query: queryOf({ q: "雨" }) },
    }));

    expect(store.get(libraryRouteAtom).workSelection).toBeNull();
    expect(store.get(workSelectionAtom)).toEqual(singleWorkSelection("a"));
  });

  it("別の作品の ?work= になると、残したアンカーを捨てる", () => {
    const store = createStore();
    store.set(selectOnlyWorkAtom, "a");
    store.set(toggleWorkSelectionAtom, "b");
    store.set(toggleWorkSelectionAtom, "b");

    store.set(appRouteStore.navigateAtom, (route: AppRoute) => ({
      ...route,
      library: { ...route.library, selectedWorkId: "d" },
    }));

    expect(store.get(workSelectionAtom)).toEqual(singleWorkSelection("d"));
  });

  it("アンカーは URL にも履歴エントリーにも書かれない", () => {
    const store = createStore();
    store.set(selectOnlyWorkAtom, "a");
    store.set(toggleWorkSelectionAtom, "b");
    store.set(toggleWorkSelectionAtom, "b");

    const { url, entryState } = appRouteCodec.serialize(store.get(appRouteStore.routeAtom));

    expect(url).toContain("work=a");
    expect(JSON.stringify(entryState)).not.toContain("anchor");
  });
});
