import { describe, expect, it } from "vitest";
import { createStore } from "jotai";
import { libraryRouteAtom } from "../../src/entities/library/model/navigationAtoms";
import {
  EMPTY_WORK_SELECTION,
  singleWorkSelection,
  toggleWork,
} from "../../src/entities/library/workSelection";
import { openFocusModeAtom } from "../../src/entities/navigation/model/appRouteStore";
import { queryOf, tagTerm, tagsQuery, withKeywordText } from "../helpers/queries";
import { changedQuery } from "../../src/entities/library/model/queryEdits";
import { parseKeyword } from "@mimimilli/shared";
import { clearPendingOps, pendingWrites, seedAppMode, seedLibraryRoute } from "../helpers/route";
import { buildSmartFolder, defaultSmartFolders } from "../helpers/smartFolders";
import { appRouteStore, appRouteAtom } from "../../src/entities/navigation/model/appRouteStore";
import {
  addLibraryTagAtom,
  backToLibraryValueListAtom,
  correctLibraryWorkSelectionAtom,
  dropLibraryGroupAtom,
  normalizeLibraryFolderAtom,
  openLibraryFolderAtom,
  settleLibraryFolderAtom,
  openLibraryGroupValueAtom,
  openLibraryTagAtom,
  resetLibraryQueryAtom,
  reshuffleLibrarySeedAtom,
  searchLibraryInAllAtom,
  selectLibraryGroupValueAtom,
  selectLibraryWorksAtom,
  narrowLibraryByKeywordAtom,
  setLibraryQueryAtom,
  setLibraryGroupSortAtom,
  setLibrarySortAtom,
} from "../../src/entities/library/model/navigationActions";

function setup(patch: Parameters<typeof seedLibraryRoute>[1] = {}) {
  const store = createStore();
  seedLibraryRoute(store, patch);
  return store;
}

const lib = (store: ReturnType<typeof createStore>) => store.get(libraryRouteAtom);

const setNormalized = (store: ReturnType<typeof createStore>) =>
  store.set(normalizeLibraryFolderAtom, folders);

const folders = [
  ...defaultSmartFolders(),
  buildSmartFolder({ id: "by-cv", groupBy: { kind: "prefix", prefix: "cv" } }),
  buildSmartFolder({ id: "sf-own" }),
];

describe("開いているスマートフォルダーが消えたときの退避（normalizeLibraryFolderAtom）", () => {
  const withoutAdded = folders.filter((folder) => folder.id !== "added");

  it("ライブラリでは履歴を積まずに置き換え、チップ・検索語は残す", () => {
    const store = setup({ folderId: "added", query: queryOf({ tags: ["cv/a"], q: "x" }) });
    clearPendingOps(store);

    store.set(normalizeLibraryFolderAtom, withoutAdded);

    expect(lib(store)).toMatchObject({
      folderId: "all",
      query: queryOf({ tags: ["cv/a"], q: "x" }),
    });
    expect(pendingWrites(store)).toEqual(["replace"]);
  });

  it("作品ページでは画面を保ったまま、保持しているライブラリの folderId を置き換える", () => {
    const store = createStore();
    seedLibraryRoute(store, { folderId: "added", query: queryOf({ tags: ["cv/a"], q: "x" }) });
    seedAppMode(store, { workPage: "work-1" });
    clearPendingOps(store);

    store.set(normalizeLibraryFolderAtom, withoutAdded);

    expect(lib(store)).toMatchObject({
      folderId: "all",
      query: queryOf({ tags: ["cv/a"], q: "x" }),
    });
    expect(store.get(appRouteAtom)).toMatchObject({ mode: "workPage", workId: "work-1" });
    expect(pendingWrites(store)).toEqual(["replace"]);
  });
});

describe("グループ分けを変えた保存の補正（dropLibraryGroupAtom）", () => {
  it("そのフォルダーを指しているときだけ group と groupSort を外し、チップ・検索語・並び・seed は残す", () => {
    const store = setup({
      folderId: "by-cv",
      group: "藤田茜",
      groupSort: "name-asc",
      query: queryOf({ tags: ["ASMR"], q: "x" }),
      sort: "title-asc",
      seed: 5,
    });
    clearPendingOps(store);

    store.set(dropLibraryGroupAtom, "other");
    expect(lib(store).group).toBe("藤田茜");
    expect(pendingWrites(store)).toEqual([]);

    store.set(dropLibraryGroupAtom, "by-cv");
    expect(lib(store)).toMatchObject({
      group: null,
      groupSort: null,
      query: queryOf({ tags: ["ASMR"], q: "x" }),
      sort: "title-asc",
      seed: 5,
    });
    expect(pendingWrites(store)).toEqual(["replace"]);
  });
});

describe("サイドバーからの入り直し（openLibraryFolderAtom）", () => {
  it("フォルダーを切り替えるとチップ・検索語・グループの値・選択中の作品・今の並びを消し、新しい seed を入れる", () => {
    const store = setup({
      folderId: "by-cv",
      group: "藤田茜",
      query: queryOf({ tags: ["cv/藤田茜"], q: "藤田" }),
      selectedWorkId: "work-1",
      sort: "title-asc",
      seed: 1,
    });

    store.set(openLibraryFolderAtom, "fav");

    expect(lib(store)).toMatchObject({
      folderId: "fav",
      group: null,
      query: null,
      selectedWorkId: null,
      sort: null,
    });
    expect(lib(store).seed).not.toBe(1);
    expect(pendingWrites(store)).toEqual(["push"]);
  });

  it("画面がファイルでも library に切り替わる", () => {
    const store = createStore();
    seedAppMode(store, "files");

    store.set(openLibraryFolderAtom, "fav");

    expect(store.get(appRouteAtom).mode).toBe("library");
  });

  it("グループの値のクイックオーバーレイから入ると、その値の作品一覧へ今の並びを捨てて入る", () => {
    const store = setup({ sort: "title-asc", query: queryOf({ tags: ["ASMR"], q: "x" }) });

    store.set(openLibraryGroupValueAtom, "by-cv", "藤田茜");

    expect(lib(store)).toMatchObject({
      folderId: "by-cv",
      group: "藤田茜",
      query: null,
      sort: null,
    });
  });
});

describe("route の正規化（normalizeLibraryFolderAtom）", () => {
  it("存在しないスマートフォルダーは「すべて」へ。グループ分けの無いフォルダーの group は落とす", () => {
    const gone = setup({
      folderId: "sf-gone",
      group: "x",
      query: queryOf({ tags: ["ASMR"], q: "a" }),
    });
    setNormalized(gone);
    expect(lib(gone)).toMatchObject({
      folderId: "all",
      group: null,
      query: queryOf({ tags: ["ASMR"], q: "a" }),
    });

    const ungrouped = setup({ folderId: "fav", group: "x" });
    setNormalized(ungrouped);
    expect(lib(ungrouped)).toMatchObject({ folderId: "fav", group: null });
  });

  it("今のグループ分けの形に合わない group は落とし、形が合えば残す", () => {
    const byYear = [
      ...folders,
      buildSmartFolder({ id: "by-year", groupBy: { kind: "addedYear" } }),
    ];
    const invalid = setup({
      folderId: "by-year",
      group: "藤田茜",
      query: queryOf({ q: "a" }),
      sort: "title-asc",
    });
    invalid.set(normalizeLibraryFolderAtom, byYear);
    expect(lib(invalid)).toMatchObject({
      group: null,
      query: queryOf({ q: "a" }),
      sort: "title-asc",
    });

    const valid = setup({ folderId: "by-year", group: "2024" });
    valid.set(normalizeLibraryFolderAtom, byYear);
    expect(pendingWrites(valid)).toEqual(["replace"]);
    clearPendingOps(valid);
    valid.set(normalizeLibraryFolderAtom, byYear);
    expect(lib(valid).group).toBe("2024");
    expect(pendingWrites(valid)).toEqual([]);
  });

  it("整合している route は動かさない（初めて見たグループ分けの記録を除く）", () => {
    const store = setup({ folderId: "by-cv", group: "藤田茜" });
    setNormalized(store);
    expect(lib(store).groupByKey).toBe("prefix:cv");
    expect(pendingWrites(store)).toEqual(["replace"]);
    clearPendingOps(store);
    setNormalized(store);
    expect(pendingWrites(store)).toEqual([]);
  });
});

describe("グループの値の選択（selectLibraryGroupValueAtom）", () => {
  it("値一覧から値を選ぶと、チップ・検索語・今の並び・seed を保ったままその値の作品一覧へ進む", () => {
    const store = setup({
      folderId: "by-cv",
      group: null,
      query: queryOf({ tags: ["ASMR"], q: "x" }),
      sort: "title-asc",
      seed: 5,
    });

    store.set(selectLibraryGroupValueAtom, "藤田茜");

    expect(lib(store)).toMatchObject({
      group: "藤田茜",
      query: queryOf({ tags: ["ASMR"], q: "x" }),
      sort: "title-asc",
      seed: 5,
    });
  });

  it("作品一覧の兄弟の値へ移ると、チップ・検索語は保つ", () => {
    const store = setup({
      folderId: "by-cv",
      group: "藤田茜",
      query: queryOf({ tags: ["ASMR"], q: "x" }),
      selectedWorkId: "work-1",
    });

    store.set(selectLibraryGroupValueAtom, "霧島レイ");

    expect(lib(store)).toMatchObject({
      group: "霧島レイ",
      query: queryOf({ tags: ["ASMR"], q: "x" }),
      selectedWorkId: null,
    });
  });

  it("同じ値を選んでも何もしない", () => {
    const store = setup({ folderId: "by-cv", group: "藤田茜" });
    clearPendingOps(store);

    store.set(selectLibraryGroupValueAtom, "藤田茜");

    expect(pendingWrites(store)).toEqual([]);
  });
});

describe("値一覧へ戻る（backToLibraryValueListAtom）", () => {
  it("値の作品一覧から、そのスマートフォルダーの値一覧へ戻る。チップ・検索語・今の並びは保つ", () => {
    const store = setup({
      folderId: "by-cv",
      group: "藤田茜",
      query: queryOf({ tags: ["ASMR"], q: "x" }),
      sort: "title-asc",
      selectedWorkId: "work-1",
    });

    store.set(backToLibraryValueListAtom);

    expect(lib(store)).toMatchObject({
      folderId: "by-cv",
      group: null,
      query: queryOf({ tags: ["ASMR"], q: "x" }),
      sort: "title-asc",
      selectedWorkId: null,
    });
  });

  it("値を選んでいないときは何もしない", () => {
    const store = setup({ folderId: "by-cv", group: null });
    clearPendingOps(store);

    store.set(backToLibraryValueListAtom);

    expect(pendingWrites(store)).toEqual([]);
  });
});

describe("タグの行き先（ADR-0041 の表）", () => {
  const saved = (id: string) => folders.find((folder) => folder.id === id)!.query;

  it("openLibraryTagAtom: どの場所からでも「すべて」＋そのタグ。他の検索条件・グループは置き換える", () => {
    const store = setup({
      folderId: "by-cv",
      group: "藤田茜",
      query: queryOf({ tags: ["サークル/月白製作所"], q: "x" }),
      sort: "title-asc",
    });

    store.set(openLibraryTagAtom, tagTerm("cv/霧島レイ"));

    expect(lib(store)).toMatchObject({
      folderId: "all",
      group: null,
      query: tagsQuery(["cv/霧島レイ"]),
      sort: null,
    });
  });

  it("openLibraryTagAtom: すでに「すべて」の作品一覧なら並びと seed を保ったままタグを置き換える", () => {
    const store = setup({
      folderId: "all",
      query: queryOf({ tags: ["ASMR"] }),
      sort: "title-asc",
      seed: 9,
    });

    store.set(openLibraryTagAtom, tagTerm("cv/藤田茜"));

    expect(lib(store)).toMatchObject({
      query: tagsQuery(["cv/藤田茜"]),
      sort: "title-asc",
      seed: 9,
    });
  });

  it("openLibraryTagAtom: 作品ページからは mode が library になる", () => {
    const store = createStore();
    seedAppMode(store, { workPage: "work-1" });

    store.set(openLibraryTagAtom, tagTerm("cv/藤田茜"));

    const route = store.get(appRouteAtom);
    expect(route.mode).toBe("library");
    expect("workId" in route).toBe(false);
    expect(route.library.folderId).toBe("all");
  });

  it("addLibraryTagAtom: 作品一覧ならその一覧に含むタグを足す（フォルダーは変えない）", () => {
    const store = setup({ folderId: "fav", query: tagsQuery(["サークル/月白製作所"]) });

    store.set(addLibraryTagAtom, saved("fav"), tagTerm("cv/藤田茜"), "all");

    expect(lib(store)).toMatchObject({
      folderId: "fav",
      query: tagsQuery(["サークル/月白製作所", "cv/藤田茜"]),
    });
  });

  it("addLibraryTagAtom: 検索条件が保存どおり（null）なら、保存の条件にタグを足した検索条件になる", () => {
    const store = setup({ folderId: "fav" });

    store.set(addLibraryTagAtom, saved("fav"), tagTerm("cv/藤田茜"), "all");

    expect(lib(store).query).toEqual({
      ...saved("fav"),
      tags: tagsQuery(["cv/藤田茜"]).tags,
    });
  });

  it("addLibraryTagAtom: 値一覧でも同じ値一覧にタグを足す", () => {
    const store = setup({ folderId: "by-cv", group: null });

    store.set(addLibraryTagAtom, saved("by-cv"), tagTerm("cv/藤田茜"), "all");

    expect(lib(store)).toMatchObject({
      folderId: "by-cv",
      group: null,
      query: tagsQuery(["cv/藤田茜"]),
    });
  });

  it("addLibraryTagAtom: 作品ページから押すと mode が library になって保持している一覧に足す", () => {
    const store = createStore();
    seedLibraryRoute(store, { folderId: "fav" });
    seedAppMode(store, { workPage: "work-1" });

    store.set(addLibraryTagAtom, saved("fav"), tagTerm("cv/藤田茜"), "all");

    expect(store.get(appRouteAtom).mode).toBe("library");
    expect(lib(store).folderId).toBe("fav");
  });

  it("setLibraryQueryAtom: 作品ページから、保持中と同じ条件を渡すとライブラリへ移る", () => {
    const query = tagsQuery(["cv/藤田茜"]);
    const store = createStore();
    seedLibraryRoute(store, { folderId: "fav", query });
    seedAppMode(store, { workPage: "work-1" });

    store.set(setLibraryQueryAtom, saved("fav"), query, "push");

    expect(store.get(appRouteAtom).mode).toBe("library");
    expect(lib(store).query).toEqual(query);
  });

  it("addLibraryTagAtom: 含むタグがすでにあるときは何もしない（解除しない・履歴も積まない）", () => {
    const store = setup({ query: tagsQuery(["cv/藤田茜"]), selectedWorkId: "work-1" });
    clearPendingOps(store);

    store.set(addLibraryTagAtom, saved("all"), tagTerm("cv/藤田茜"), "all");

    expect(lib(store).query).toEqual(tagsQuery(["cv/藤田茜"]));
    expect(lib(store).selectedWorkId).toBe("work-1");
    expect(pendingWrites(store)).toEqual([]);
  });

  it("addLibraryTagAtom: タグは足した順に並ぶ（year/2025 のような名前も単なる実タグ）", () => {
    const store = setup({ query: tagsQuery(["year/2025"]) });

    store.set(addLibraryTagAtom, saved("all"), tagTerm("cv/藤田茜"), "all");

    expect(lib(store).query?.tags.all.map((term) => term.kind === "tag" && term.tag)).toEqual([
      "year/2025",
      "cv/藤田茜",
    ]);
  });

  it("連続操作は反映先の route から判定する: 主クリックのあとの Ctrl+クリックで、先のタグが消えない", () => {
    const store = setup({ folderId: "all" });

    store.set(openLibraryTagAtom, tagTerm("cv/藤田茜"));
    store.set(addLibraryTagAtom, saved("all"), tagTerm("cv/霧島レイ"), "all");

    expect(lib(store).query).toEqual(tagsQuery(["cv/藤田茜", "cv/霧島レイ"]));
  });

  it("addLibraryTagAtom: 選択中の作品をクリアする", () => {
    const store = setup({ selectedWorkId: "work-1" });

    store.set(addLibraryTagAtom, saved("all"), tagTerm("cv/藤田茜"), "all");

    expect(lib(store).selectedWorkId).toBeNull();
  });

  it("addLibraryTagAtom: 除外にあるタグを含むに足すと、除外から含むへ移る（履歴は1手）", () => {
    const store = setup({ query: tagsQuery([], ["a"]) });
    clearPendingOps(store);

    store.set(addLibraryTagAtom, saved("all"), tagTerm("a"), "all");

    expect(lib(store).query).toEqual(tagsQuery(["a"]));
    expect(pendingWrites(store)).toHaveLength(1);
  });

  it("addLibraryTagAtom: NOT の側に足すと、含むにあるタグは NOT へ移る", () => {
    const store = setup({ query: tagsQuery(["a", "b"]) });

    store.set(addLibraryTagAtom, saved("all"), tagTerm("a"), "none");

    expect(lib(store).query).toEqual(tagsQuery(["b"], ["a"]));
  });

  it("resetLibraryQueryAtom: 値を選んだ作品一覧は、条件と作品のソートを戻し、値のソートは残す。選択中の作品を外す", () => {
    const store = setup({
      folderId: "by-cv",
      query: tagsQuery(["a"]),
      sort: "title-asc",
      groupSort: "name-asc",
      selectedWorkId: "work-1",
    });

    store.set(resetLibraryQueryAtom, "works");

    expect(lib(store)).toMatchObject({
      query: null,
      sort: null,
      groupSort: "name-asc",
      selectedWorkId: null,
    });
  });

  it("resetLibraryQueryAtom: 値一覧は条件と値のソートを戻し、作品のソートは触らない", () => {
    const store = setup({
      folderId: "by-cv",
      query: tagsQuery(["a"]),
      sort: "title-asc",
      groupSort: "name-asc",
    });

    store.set(resetLibraryQueryAtom, "value-list");

    expect(lib(store)).toMatchObject({ query: null, sort: "title-asc", groupSort: null });
  });

  it("resetLibraryQueryAtom: 値一覧は値のソートだけを変えていても戻す。何も変えていなければ何もしない", () => {
    const store = setup({ folderId: "by-cv", groupSort: "name-asc" });
    store.set(resetLibraryQueryAtom, "value-list");
    expect(lib(store).groupSort).toBeNull();

    clearPendingOps(store);
    store.set(resetLibraryQueryAtom, "value-list");
    expect(pendingWrites(store)).toEqual([]);

    // 作品一覧では、値のソートだけが違っても何もしない
    const works = setup({ folderId: "by-cv", group: "藤田", groupSort: "name-asc" });
    clearPendingOps(works);
    works.set(resetLibraryQueryAtom, "works");
    expect(lib(works).groupSort).toBe("name-asc");
    expect(pendingWrites(works)).toEqual([]);
  });

  it("setLibraryQueryAtom（push）はチップの操作として選択中の作品をクリアし、保存と同じ検索条件は null で書く", () => {
    const store = setup({
      folderId: "fav",
      query: tagsQuery(["a"]),
      selectedWorkId: "work-1",
    });

    store.set(setLibraryQueryAtom, saved("fav"), tagsQuery(["a", "b"]), "push");
    expect(lib(store)).toMatchObject({ query: tagsQuery(["a", "b"]), selectedWorkId: null });

    store.set(setLibraryQueryAtom, saved("fav"), saved("fav"), "push");
    expect(lib(store).query).toBeNull();
  });
});

describe("補正は画面を動かさない", () => {
  it("作品ページで保持しているライブラリの group を外しても、作品ページのまま置き換える", () => {
    const store = setup({ folderId: "by-cv", group: "藤田茜", sort: "title-asc" });
    seedAppMode(store, { workPage: "work-1" });
    clearPendingOps(store);

    store.set(dropLibraryGroupAtom, "by-cv");

    expect(store.get(appRouteAtom)).toMatchObject({ mode: "workPage", workId: "work-1" });
    expect(lib(store)).toMatchObject({ group: null, sort: "title-asc" });
    expect(pendingWrites(store)).toEqual(["replace"]);
  });
});

describe("履歴の積み方", () => {
  const ops = (store: ReturnType<typeof createStore>) =>
    store.get(appRouteStore.sync.pendingOpsAtom).map((op) => op.write);

  it("上書きのあとの入り直しは、URLが同じでも置き換える", () => {
    const store = setup({ folderId: "sf-own", sort: "title-asc" });
    clearPendingOps(store);

    store.set(settleLibraryFolderAtom, store.get(appRouteAtom), "sf-own", true);

    expect(ops(store)).toEqual(["replace"]);
    expect(lib(store)).toMatchObject({ folderId: "sf-own", sort: null });
  });

  it("新規保存のあとの入り直しは履歴を積み、保存前の画面へ戻れる。同じ場所なら置き換える", () => {
    const store = setup({ folderId: "all", query: queryOf({ tags: ["ASMR"], q: "雨" }) });
    clearPendingOps(store);

    store.set(settleLibraryFolderAtom, store.get(appRouteAtom), "sf-new");
    expect(ops(store)).toEqual(["push"]);
    expect(lib(store)).toMatchObject({ folderId: "sf-new", query: null });

    store.set(settleLibraryFolderAtom, store.get(appRouteAtom), "sf-new");
    expect(ops(store)).toEqual(["push", "replace"]);
  });

  it("await の間に層を開いた・別の画面へ移った・作品ページの別の作品へ移ったときは、何もせず今の状態を保つ", () => {
    const layered = setup({
      folderId: "sf-own",
      sort: "title-asc",
      query: queryOf({ tags: ["ASMR"] }),
    });
    const started = layered.get(appRouteAtom);
    layered.set(openFocusModeAtom);
    clearPendingOps(layered);

    layered.set(settleLibraryFolderAtom, started, "sf-new");

    expect(layered.get(appRouteAtom)).toMatchObject({
      mode: "library",
      layer: { kind: "focus" },
    });
    expect(lib(layered)).toMatchObject({
      folderId: "sf-own",
      sort: "title-asc",
      query: queryOf({ tags: ["ASMR"] }),
    });
    expect(pendingWrites(layered)).toEqual([]);

    const away = setup({ folderId: "sf-own" });
    const awayStarted = away.get(appRouteAtom);
    seedAppMode(away, "files");
    clearPendingOps(away);

    away.set(settleLibraryFolderAtom, awayStarted, "sf-new");

    expect(away.get(appRouteAtom)).toMatchObject({ mode: "files" });
    expect(lib(away).folderId).toBe("sf-own");
    expect(pendingWrites(away)).toEqual([]);

    const detail = setup({ folderId: "sf-own" });
    seedAppMode(detail, { workPage: "work-a" });
    const detailStarted = detail.get(appRouteAtom);
    seedAppMode(detail, { workPage: "work-b" });
    clearPendingOps(detail);

    detail.set(settleLibraryFolderAtom, detailStarted, "sf-new");

    expect(detail.get(appRouteAtom)).toMatchObject({ mode: "workPage", workId: "work-b" });
    expect(pendingWrites(detail)).toEqual([]);
  });

  it("始めたとき作品ページにいて、そのまま動いていなければ、新しいフォルダーへ入る", () => {
    const store = setup({ folderId: "sf-own" });
    seedAppMode(store, { workPage: "work-a" });
    clearPendingOps(store);

    store.set(settleLibraryFolderAtom, store.get(appRouteAtom), "sf-new");

    expect(store.get(appRouteAtom)).toMatchObject({ mode: "library" });
    expect(lib(store).folderId).toBe("sf-new");
    expect(ops(store)).toEqual(["push"]);
  });

  it("待つ間に検索語・チップ・選択・並び・seed を変えていたら、入り直してそれを消さない", () => {
    const changes: Array<Parameters<typeof seedLibraryRoute>[1]> = [
      { query: queryOf({ q: "藤田" }) },
      { query: queryOf({ tags: ["ASMR"] }) },
      { selectedWorkId: "work-1" },
      { sort: "title-desc" },
      { groupSort: "name-asc" },
      { seed: 12345 },
    ];
    for (const change of changes) {
      const store = setup({ folderId: "sf-own", sort: "title-asc" });
      const started = store.get(appRouteAtom);
      seedLibraryRoute(store, change);
      clearPendingOps(store);

      store.set(settleLibraryFolderAtom, started, "sf-own");

      expect(lib(store)).toMatchObject(change);
      expect(pendingWrites(store)).toEqual([]);
    }
  });

  it("通常の並び変更は replace", () => {
    const store = setup({ folderId: "sf-own" });
    clearPendingOps(store);

    store.set(setLibrarySortAtom, "title-asc", "added-desc");

    expect(ops(store)).toEqual(["replace"]);
  });
});

describe("同じ場所への入り直しは履歴を積まない", () => {
  const ops = (store: ReturnType<typeof createStore>) =>
    store.get(appRouteStore.sync.pendingOpsAtom).map((op) => op.write);
  const reentered = (store: ReturnType<typeof createStore>, seed: number) => {
    expect(lib(store).seed).not.toBe(seed);
    expect(lib(store).sort).toBeNull();
  };

  it("開いている行を押し直すと置き換える。別の行なら積む", () => {
    const store = setup({ folderId: "fav", sort: "title-asc", seed: 5 });
    clearPendingOps(store);

    store.set(openLibraryFolderAtom, "fav");
    expect(ops(store)).toEqual(["replace"]);
    reentered(store, 5);

    store.set(openLibraryFolderAtom, "by-cv");
    expect(ops(store)).toEqual(["replace", "push"]);
  });

  it("チップ・検索語・値を持つ場所からの押し直しは、行き先が違うので積む", () => {
    for (const patch of [
      { query: queryOf({ q: "x" }) },
      { query: queryOf({ tags: ["ASMR"] }) },
      { group: "藤田茜" },
    ]) {
      const store = setup({ folderId: "by-cv", ...patch });
      clearPendingOps(store);
      store.set(openLibraryFolderAtom, "by-cv");
      expect(ops(store)).toEqual(["push"]);
    }
  });

  it("開いている値をクイックオーバーレイから押し直すと置き換える", () => {
    const store = setup({ folderId: "by-cv", group: "藤田茜", seed: 5 });
    clearPendingOps(store);

    store.set(openLibraryGroupValueAtom, "by-cv", "藤田茜");

    expect(ops(store)).toEqual(["replace"]);
    reentered(store, 5);
  });

  it("すでに「すべて」で同じ検索条件なら、「すべて」で探しても置き換える", () => {
    const store = setup({ folderId: "all", query: tagsQuery(["ASMR"]), seed: 5 });
    clearPendingOps(store);

    store.set(searchLibraryInAllAtom, tagsQuery(["ASMR"]));

    expect(ops(store)).toEqual(["replace"]);
    reentered(store, 5);
  });

  it("作品ページ・ファイルからの入り直しは、同じ library の値でも画面が変わるので積む", () => {
    const store = setup({ folderId: "fav" });
    seedAppMode(store, "files");
    clearPendingOps(store);

    store.set(openLibraryFolderAtom, "fav");

    expect(ops(store)).toEqual(["push"]);
  });
});

describe("キーワードの置き換え（narrowLibraryByKeywordAtom は push。setLibraryQueryAtom の replace はチップのポップオーバーの2回目から）", () => {
  const saved = (id: string) => folders.find((folder) => folder.id === id)!.query;
  const withWords = (query: ReturnType<typeof saved>, text: string) => withKeywordText(query, text);

  it("作品一覧ならその一覧のキーワードを置き換える（履歴を積む）。ほかの欄は保つ", () => {
    const store = setup({ folderId: "fav", query: tagsQuery(["ASMR"]) });
    clearPendingOps(store);

    store.set(narrowLibraryByKeywordAtom, saved("fav"), parseKeyword("藤田"), "works");

    expect(lib(store)).toMatchObject({
      folderId: "fav",
      query: queryOf({ tags: ["ASMR"], q: "藤田" }),
    });
    expect(pendingWrites(store)).toEqual(["push"]);
  });

  it("作品ページ・ファイルからの最初の入力は履歴を積み、そのあとのライブラリの中の入力は置き換える", () => {
    for (const mode of [{ workPage: "work-1" }, "files"] as const) {
      const store = setup({ folderId: "fav" });
      seedAppMode(store, mode);
      clearPendingOps(store);

      store.set(setLibraryQueryAtom, saved("fav"), withWords(saved("fav"), "藤"), "replace");
      expect(store.get(appRouteAtom)).toMatchObject({ mode: "library" });
      expect(pendingWrites(store)).toEqual(["push"]);

      store.set(setLibraryQueryAtom, saved("fav"), withWords(saved("fav"), "藤田"), "replace");
      expect(pendingWrites(store)).toEqual(["push", "replace"]);
    }
  });

  it("同じキーワードなら何もしない", () => {
    const store = setup({ query: queryOf({ q: "藤田" }) });
    clearPendingOps(store);

    store.set(narrowLibraryByKeywordAtom, saved("all"), parseKeyword("藤田"), "works");

    expect(pendingWrites(store)).toEqual([]);
  });

  it("打鍵（replace）は選択中の作品を動かさず、チップの操作（push）は外す", () => {
    const store = setup({ folderId: "fav", selectedWorkId: "work-1" });

    store.set(setLibraryQueryAtom, saved("fav"), withWords(saved("fav"), "藤"), "replace");
    expect(lib(store).selectedWorkId).toBe("work-1");

    store.set(setLibraryQueryAtom, saved("fav"), tagsQuery(["a"]), "push");
    expect(lib(store).selectedWorkId).toBeNull();
  });

  it("値一覧でも、その値一覧のキーワードを置き換える（replace）", () => {
    const store = setup({ folderId: "by-cv", group: null, query: tagsQuery(["ASMR"]) });
    clearPendingOps(store);

    store.set(
      setLibraryQueryAtom,
      saved("by-cv"),
      queryOf({ tags: ["ASMR"], q: "藤田" }),
      "replace",
    );

    expect(lib(store)).toMatchObject({
      folderId: "by-cv",
      group: null,
      query: queryOf({ tags: ["ASMR"], q: "藤田" }),
    });
    expect(pendingWrites(store)).toEqual(["replace"]);
  });

  it("キーワードを空にすると、保存にキーワードが無ければ保存どおり（null）に戻る", () => {
    const store = setup({ folderId: "by-cv", group: null, query: queryOf({ q: "藤田" }) });

    store.set(narrowLibraryByKeywordAtom, saved("by-cv"), [], "works");

    expect(lib(store).query).toBeNull();
  });

  it("値一覧にいるときに語で絞る（narrow・value-list）と、「すべて」＋そのキーワードに入り直す", () => {
    const store = setup({ folderId: "by-cv", group: null, sort: "title-asc" });

    store.set(narrowLibraryByKeywordAtom, saved("by-cv"), parseKeyword("藤田"), "value-list");

    expect(lib(store)).toMatchObject({
      folderId: "all",
      group: null,
      query: queryOf({ q: "藤田" }),
      sort: null,
    });
    expect(pendingWrites(store)).toEqual(["push"]);
  });

  it("組めない語の並び（11語）は何も書かない", () => {
    const store = setup({ folderId: "fav" });
    clearPendingOps(store);
    const words = Array.from({ length: 11 }, (_, i) => `w${i}`).join(" ");

    store.set(narrowLibraryByKeywordAtom, saved("fav"), parseKeyword(words), "works");

    expect(lib(store).query).toBeNull();
    expect(pendingWrites(store)).toEqual([]);
  });
});

describe("0件時の「すべて」で探す（searchLibraryInAllAtom）", () => {
  it("保存と違う条件（carried）だけを持って「すべて」へ移る。今の並びは捨てて新しい seed", () => {
    const store = setup({
      folderId: "fav",
      query: queryOf({ tags: ["cv/藤田茜"], q: "藤田" }),
      sort: "title-asc",
      seed: 3,
    });
    const folder = folders.find((item) => item.id === "fav")!;
    const current = { ...folder.query, ...queryOf({ tags: ["cv/藤田茜"], q: "藤田" }) };

    store.set(searchLibraryInAllAtom, changedQuery(folder.query, current));

    expect(lib(store)).toMatchObject({
      folderId: "all",
      group: null,
      query: queryOf({ tags: ["cv/藤田茜"], q: "藤田" }),
      sort: null,
    });
    expect(lib(store).seed).not.toBe(3);
    expect(pendingWrites(store)).toEqual(["push"]);
  });
});

describe("今の値の並び", () => {
  it("setLibraryGroupSortAtom は今の値の並びを replace で書き、同じ並びなら何もしない", () => {
    const store = setup({ folderId: "by-cv" });
    clearPendingOps(store);

    store.set(setLibraryGroupSortAtom, "name-asc");
    expect(lib(store).groupSort).toBe("name-asc");
    expect(pendingWrites(store)).toEqual(["replace"]);

    clearPendingOps(store);
    store.set(setLibraryGroupSortAtom, "name-asc");
    expect(pendingWrites(store)).toEqual([]);
  });

  it("サイドバーから入り直すと今の値の並びは既定に戻り、値を選んで戻っても保たれる", () => {
    const store = setup({ folderId: "by-cv", groupSort: "last-played", sort: "title-asc" });

    store.set(selectLibraryGroupValueAtom, "藤田茜");
    expect(lib(store)).toMatchObject({ group: "藤田茜", groupSort: "last-played" });

    store.set(backToLibraryValueListAtom);
    expect(lib(store)).toMatchObject({ group: null, groupSort: "last-played" });

    store.set(openLibraryFolderAtom, "by-cv");
    expect(lib(store).groupSort).toBeNull();
    expect(lib(store).sort).toBeNull();
  });
});

describe("今の並びとランダムの seed", () => {
  it("setLibrarySortAtom は今の並びを replace で書く", () => {
    const store = setup();
    clearPendingOps(store);

    store.set(setLibrarySortAtom, "title-asc", "added-desc");

    expect(lib(store).sort).toBe("title-asc");
    expect(pendingWrites(store)).toEqual(["replace"]);
  });

  it("同じ並びなら何もしない", () => {
    const store = setup({ sort: "title-asc" });
    clearPendingOps(store);

    store.set(setLibrarySortAtom, "title-asc", "title-asc");

    expect(pendingWrites(store)).toEqual([]);
  });

  it("reshuffleLibrarySeedAtom は新しい seed を replace で入れ、今の並びは変えない", () => {
    const store = setup({ sort: "random", seed: 1 });
    clearPendingOps(store);

    store.set(reshuffleLibrarySeedAtom);

    expect(lib(store).seed).not.toBe(1);
    expect(lib(store).sort).toBe("random");
    expect(pendingWrites(store)).toEqual(["replace"]);
  });
});

describe("selectLibraryWorksAtom の履歴コミット種別", () => {
  const multi = (...ids: string[]) =>
    ids.slice(1).reduce((selection, id) => toggleWork(selection, id), singleWorkSelection(ids[0]!));

  it("未選択→選択は push（戻るで未選択に戻れるように）", () => {
    const store = createStore();

    store.set(selectLibraryWorksAtom, singleWorkSelection("work-1"));

    expect(pendingWrites(store)).toEqual(["push"]);
  });

  it("選択→別作品への切替は replace", () => {
    const store = createStore();
    store.set(selectLibraryWorksAtom, singleWorkSelection("work-1"));
    clearPendingOps(store);

    store.set(selectLibraryWorksAtom, singleWorkSelection("work-2"));

    expect(pendingWrites(store)).toEqual(["replace"]);
  });

  it("選択→解除は replace", () => {
    const store = createStore();
    store.set(selectLibraryWorksAtom, singleWorkSelection("work-1"));
    clearPendingOps(store);

    store.set(selectLibraryWorksAtom, EMPTY_WORK_SELECTION);

    expect(pendingWrites(store)).toEqual(["replace"]);
  });

  it("1件→2件は ?work= を外して replace し、複数選択は route が持つ", () => {
    const store = createStore();
    store.set(selectLibraryWorksAtom, singleWorkSelection("work-1"));
    clearPendingOps(store);

    store.set(selectLibraryWorksAtom, multi("work-1", "work-2"));

    expect(pendingWrites(store)).toEqual(["replace"]);
    expect(lib(store).selectedWorkId).toBeNull();
    expect([...(lib(store).workSelection?.ids ?? [])]).toEqual(["work-1", "work-2"]);
  });

  it("未選択→2件は replace（URL もエントリーの状態も変わらないので、同期は履歴へ書かない）", () => {
    const store = createStore();
    clearPendingOps(store);

    store.set(selectLibraryWorksAtom, multi("work-1", "work-2"));

    expect(lib(store).workSelection).not.toBeNull();
    expect(pendingWrites(store)).toEqual(["replace"]);
  });

  it("2件→1件に減らす補正は履歴を積まず置き換え、複数選択を外す", () => {
    const store = createStore();
    store.set(selectLibraryWorksAtom, multi("work-1", "work-2"));
    clearPendingOps(store);

    store.set(correctLibraryWorkSelectionAtom, singleWorkSelection("work-2"));

    expect(pendingWrites(store)).toEqual(["replace"]);
    expect(lib(store)).toMatchObject({ selectedWorkId: "work-2", workSelection: null });
  });
});
