// 複数選択の寿命は route の遷移の1か所（normalizeAppRoute）で決まる（ADR-0045）。
import { queryOf, tagTerm } from "../helpers/queries";
import { describe, expect, it } from "vitest";
import { createStore } from "jotai";
import {
  appRouteCodec,
  createInitialAppRoute,
  normalizeAppRoute,
  type AppRoute,
} from "../../src/entities/navigation/model/appRoute";
import {
  appRouteAtom,
  appRouteStore,
  layerAtom,
  navigationDirectionAtom,
  openFocusModeAtom,
  setAppModeAtom,
} from "../../src/entities/navigation/model/appRouteStore";
import {
  deselectLibraryWorkAtom,
  dropLibraryGroupAtom,
  openLibraryTagAtom,
  selectLibraryWorksAtom,
  setLibrarySortAtom,
  settleLibraryFolderAtom,
} from "../../src/entities/library/model/navigationActions";
import { libraryRouteAtom } from "../../src/entities/library/model/navigationAtoms";
import {
  EMPTY_WORK_SELECTION,
  singleWorkSelection,
  toggleWork,
} from "../../src/entities/library/workSelection";
import { clearPendingOps, pendingWrites, seedLibraryRoute } from "../helpers/route";

const multi = toggleWork(singleWorkSelection("a"), "b");

function routeWithMulti(patch: Partial<AppRoute["library"]> = {}): AppRoute {
  const base = createInitialAppRoute();
  return {
    ...base,
    library: { ...base.library, workSelection: multi, ...patch },
  };
}

function storeWithMulti() {
  const store = createStore();
  store.set(selectLibraryWorksAtom, multi);
  return store;
}

const multiOf = (store: ReturnType<typeof createStore>) =>
  store.get(libraryRouteAtom).workSelection;

describe("normalizeAppRoute", () => {
  it("範囲が同じライブラリの遷移では、同じ参照をそのまま返す", () => {
    const current = routeWithMulti();
    const next = { ...current, library: { ...current.library, sort: "title-asc" as const } };
    expect(normalizeAppRoute(current, next)).toBe(next);
    expect(normalizeAppRoute(current, current)).toBe(current);
  });

  it("検索条件・スマートフォルダー・グループが変わると捨てる。検索条件が変わらなければ範囲を変えない", () => {
    const current = routeWithMulti();
    const dropped = (patch: Partial<AppRoute["library"]>) =>
      normalizeAppRoute(current, { ...current, library: { ...current.library, ...patch } }).library
        .workSelection;

    expect(dropped({ query: queryOf({ q: "雨" }) })).toBeNull();
    expect(dropped({ query: queryOf({ tags: ["ASMR"] }) })).toBeNull();
    expect(dropped({ folderId: "fav" })).toBeNull();
    expect(dropped({ group: "藤田茜" })).toBeNull();
    expect(dropped({ query: null })).toBe(multi);
  });

  it("ライブラリ以外の画面・単一選択（?work=）が付くと捨てる", () => {
    const current = routeWithMulti();
    expect(
      normalizeAppRoute(current, { ...current, mode: "files" }).library.workSelection,
    ).toBeNull();
    expect(
      normalizeAppRoute(current, {
        ...current,
        library: { ...current.library, selectedWorkId: "c" },
      }).library.workSelection,
    ).toBeNull();
  });
});

describe("複数選択の寿命（遷移）", () => {
  it("並びの変更・集中モードを開く操作では残る", () => {
    const store = storeWithMulti();

    store.set(setLibrarySortAtom, "title-asc", "added-desc");
    store.set(openFocusModeAtom);

    expect(multiOf(store)).toBe(multi);
  });

  it("タグの選択でスコープが変わると捨てる", () => {
    const store = storeWithMulti();
    store.set(openLibraryTagAtom, tagTerm("ASMR"));
    expect(multiOf(store)).toBeNull();
  });

  it("そのスマートフォルダーのグループ分けを変えた保存の補正では、group が無くても捨てる", () => {
    const store = storeWithMulti();

    store.set(dropLibraryGroupAtom, "other");
    expect(multiOf(store)).toBe(multi);
    store.set(dropLibraryGroupAtom, "all");

    expect(multiOf(store)).toBeNull();
  });

  it("ファイルへ移ると捨て、ライブラリへ戻っても復活しない", () => {
    const store = storeWithMulti();

    store.set(setAppModeAtom, "files");
    expect(multiOf(store)).toBeNull();
    store.set(setAppModeAtom, "library");

    expect(multiOf(store)).toBeNull();
  });

  it("?work= の単一選択へ移ると捨て、補正で選択を外したあとも複数選択は戻らない", () => {
    const store = storeWithMulti();

    seedLibraryRoute(store, { selectedWorkId: "w7" });
    expect(multiOf(store)).toBeNull();
    store.set(deselectLibraryWorkAtom);

    expect(store.get(libraryRouteAtom)).toMatchObject({
      selectedWorkId: null,
      workSelection: null,
    });
  });
});

describe("複数選択の増減と層・遷移の向き", () => {
  it("層が開いていても、複数選択を作る・解除する操作は層も遷移の向きも動かさない", () => {
    const store = createStore();
    store.set(openFocusModeAtom);
    store.set(
      appRouteStore.sync.applyFromHistoryAtom,
      (current: AppRoute) => ({ ...current }),
      "back",
    );

    store.set(selectLibraryWorksAtom, multi);
    expect(multiOf(store)).toBe(multi);
    expect(store.get(layerAtom)).not.toBeNull();
    expect(store.get(navigationDirectionAtom)).toBe("back");

    store.set(selectLibraryWorksAtom, EMPTY_WORK_SELECTION);
    expect(multiOf(store)).toBeNull();
    expect(store.get(layerAtom)).not.toBeNull();
    expect(store.get(navigationDirectionAtom)).toBe("back");
  });

  it("未選択から1件を選ぶ操作は、画面へ進む操作として層を落とす", () => {
    const store = createStore();
    store.set(openFocusModeAtom);

    store.set(selectLibraryWorksAtom, singleWorkSelection("w1"));

    expect(store.get(layerAtom)).toBeNull();
  });

  it("選択が変わらない操作では route も履歴も動かさない", () => {
    const store = createStore();
    clearPendingOps(store);

    store.set(selectLibraryWorksAtom, EMPTY_WORK_SELECTION);

    expect(pendingWrites(store)).toEqual([]);
  });
});

describe("保存の await 中の複数選択", () => {
  it("入り直しは、始めたときから route が動いていれば（複数選択の変更を含む）取りやめる", () => {
    const store = createStore();
    const started = store.get(appRouteAtom);

    store.set(selectLibraryWorksAtom, multi);
    store.set(settleLibraryFolderAtom, started, "fav");

    expect(store.get(libraryRouteAtom).folderId).toBe("all");
    expect(multiOf(store)).toBe(multi);
  });
});

describe("複数選択の寿命（履歴の移動）", () => {
  const restore = (store: ReturnType<typeof createStore>, url: string) =>
    store.set(
      appRouteStore.sync.applyFromHistoryAtom,
      (current: AppRoute) => appRouteCodec.parse(url, undefined).apply(current),
      "back",
    );

  it("同じ範囲のエントリーへ戻ると残る（集中モードを閉じて戻っても選択が消えない）", () => {
    const store = storeWithMulti();
    store.set(openFocusModeAtom);

    restore(store, "/library/all");

    expect(multiOf(store)).toBe(multi);
  });

  it("?work= が付くエントリーへ移ると捨てる", () => {
    const store = storeWithMulti();

    restore(store, "/library/all?work=RJ01234567");

    expect(store.get(libraryRouteAtom)).toMatchObject({
      selectedWorkId: "RJ01234567",
      workSelection: null,
    });
  });

  it("範囲の違うエントリー・別の画面のエントリーへ移ると捨てる", () => {
    const store = storeWithMulti();
    restore(store, "/library/all?kw=%E9%9B%A8");
    expect(multiOf(store)).toBeNull();

    const files = storeWithMulti();
    restore(files, "/files");
    expect(multiOf(files)).toBeNull();
  });

  it("複数選択は URL にも履歴エントリーの状態にも書かれない", () => {
    const { url, entryState } = appRouteCodec.serialize(routeWithMulti());
    expect(url).toBe(appRouteCodec.serialize(createInitialAppRoute()).url);
    expect(JSON.stringify(entryState)).not.toContain("workSelection");
  });
});
