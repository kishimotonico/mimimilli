import { describe, expect, it } from "vitest";
import { resolveLibraryView } from "../../src/entities/library/resolveLibraryView";
import {
  createInitialAppRoute,
  type LibraryRoute,
} from "../../src/entities/navigation/model/appRoute";
import { defaultSmartFolders, sortOf } from "../helpers/smartFolders";
import { tagsQuery, withKeywordText } from "../helpers/queries";

function route(patch: Partial<LibraryRoute> = {}): LibraryRoute {
  return { ...createInitialAppRoute().library, seed: 42, ...patch };
}

const folders = defaultSmartFolders();

function works(view: ReturnType<typeof resolveLibraryView>) {
  if (view.kind !== "works") throw new Error(`作品一覧ではありません: ${view.kind}`);
  return view;
}

describe("resolveLibraryView: 存在しない ID・グループ", () => {
  it("存在しないスマートフォルダー ID は「すべて」の作品一覧になる", () => {
    const view = resolveLibraryView(route({ folderId: "sf-gone", group: "x" }), folders);

    expect(view.folder.id).toBe("all");
    expect(view.kind).toBe("works");
    expect(view.kind === "works" && view.group).toBeNull();
  });

  it("グループ分けの無いフォルダーの group は無視する", () => {
    const view = resolveLibraryView(route({ folderId: "fav", group: "藤田茜" }), folders);

    expect(view).toMatchObject({ kind: "works", group: null, groupBy: null });
    expect(view.breadcrumb).toEqual(["お気に入り"]);
  });

  it("「すべて」が無い一覧は不正としてエラーにする", () => {
    expect(() =>
      resolveLibraryView(
        route(),
        folders.filter((f) => f.id !== "all"),
      ),
    ).toThrow();
  });
});

describe("resolveLibraryView: 検索条件", () => {
  it("route が検索条件を持たなければ保存どおり。変わった欄も無い", () => {
    const view = resolveLibraryView(route({ folderId: "added" }), folders);

    expect(view).toMatchObject({ changed: [], modified: false, queryRedundant: false });
    expect(view.query).toBe(view.folder.query);
  });

  it("route の検索条件が保存と違えば、それが今の検索条件で、変わった欄を返す", () => {
    const query = withKeywordText(folders.find((f) => f.id === "added")!.query, "藤田");
    const view = resolveLibraryView(route({ folderId: "added", query }), folders);

    expect(view.query).toBe(query);
    expect(view).toMatchObject({ changed: ["keyword"], modified: true, queryRedundant: false });
  });

  it("route の検索条件が保存と同じなら、補正で null に戻す対象（queryRedundant）", () => {
    const saved = folders.find((f) => f.id === "added")!.query;
    const view = resolveLibraryView(route({ folderId: "added", query: { ...saved } }), folders);

    expect(view).toMatchObject({ changed: [], modified: false, queryRedundant: true });
  });
});

describe("resolveLibraryView: 値一覧と作品一覧", () => {
  it("グループ分けを持つフォルダーで group が無ければ値一覧", () => {
    const view = resolveLibraryView(route({ folderId: "by-cv" }), folders);

    expect(view).toMatchObject({
      kind: "value-list",
      groupBy: { kind: "prefix", prefix: "cv" },
      breadcrumb: ["CV別"],
    });
  });

  it("値一覧でも検索条件を持つ", () => {
    const view = resolveLibraryView(
      route({ folderId: "by-cv", query: withKeywordText(tagsQuery(["ASMR"]), "藤田") }),
      folders,
    );

    expect(view).toMatchObject({
      kind: "value-list",
      changed: ["keyword", "tags"],
      modified: true,
    });
  });

  it("グループの値を選ぶと作品一覧になり、チップ・検索語・値・パンくずを返す", () => {
    const view = resolveLibraryView(
      route({
        folderId: "by-cv",
        group: "藤田茜",
        query: withKeywordText(tagsQuery(["ASMR"]), "藤田"),
      }),
      folders,
    );

    expect(view).toMatchObject({
      kind: "works",
      group: "藤田茜",
      groupBy: { kind: "prefix", prefix: "cv" },
      changed: ["keyword", "tags"],
      breadcrumb: ["CV別", "藤田茜"],
    });
  });

  it("グループ分けの無いフォルダーでも検索条件を効かせる", () => {
    const view = resolveLibraryView(
      route({ folderId: "fav", query: { ...tagsQuery(["ASMR"]), bookmarked: true } }),
      folders,
    );

    expect(view).toMatchObject({ kind: "works", changed: ["tags"], modified: true });
  });
});

describe("resolveLibraryView: 並びの解決（固定 → このページで選んだ並び → 既定 → 引き継いだ並び）", () => {
  const resolved = (patch: Partial<LibraryRoute>, list = folders) =>
    works(resolveLibraryView(route(patch), list));

  it("このページで選んだ並びが、既定より優先される", () => {
    const view = resolved({ folderId: "recent", sort: "title-asc" });

    expect(view).toMatchObject({ sort: "title-asc", sortDeviates: true, sortFixed: false });
    expect(view.canSaveSortAsDefault).toBe(true);
  });

  it("選んでいなければ、既定を持つビューは既定の並び。引き継いだ並びは使わない", () => {
    const view = resolved({ folderId: "recent", carriedSort: "title-asc" });

    expect(view).toMatchObject({ sort: "last-played", sortDeviates: false });
    expect(view.canSaveSortAsDefault).toBe(false);
  });

  it("既定を持たないビューは、引き継いだ並び。引き継いだ並びはこのページで選んだ並びではない", () => {
    const view = resolved({ folderId: "fav", carriedSort: "title-asc" });

    expect(view).toMatchObject({ sort: "title-asc", sortDeviates: false, sortFixed: false });
    expect(view.canSaveSortAsDefault).toBe(true);
  });

  it("「すべて」も既定を持たなければ引き継ぐ。持てば既定になる", () => {
    expect(resolved({ folderId: "all", carriedSort: "id-asc" }).sort).toBe("id-asc");
    const withDefault = folders.map((f) =>
      f.id === "all" ? { ...f, sort: sortOf("title-desc") } : f,
    );
    expect(resolved({ folderId: "fav", carriedSort: "id-asc" }, withDefault).sort).toBe("id-asc");
    expect(resolved({ folderId: "all", carriedSort: "id-asc" }, withDefault).sort).toBe(
      "title-desc",
    );
  });

  it("選んだ並びが既定と同じなら外れていない。既定を持たないビューで選べば外れている", () => {
    expect(resolved({ folderId: "recent", sort: "last-played" }).sortDeviates).toBe(false);
    expect(resolved({ folderId: "fav", sort: "title-asc" }).sortDeviates).toBe(true);
    expect(resolved({ folderId: "fav", sort: null }).sortDeviates).toBe(false);
  });

  it("固定のビューは固定の並びで、選んでいても変わらない。外れず、既定にもできない", () => {
    const view = resolved({ folderId: "random", sort: "title-asc", carriedSort: "id-asc" });

    expect(view).toMatchObject({ sort: "random", sortFixed: true, sortDeviates: false });
    expect(view.canSaveSortAsDefault).toBe(false);
  });

  it("次のビューへ渡す並び: 固定でない作品一覧は今の並び、固定のビューと値一覧は引き継いだ並びのまま", () => {
    expect(resolved({ folderId: "recent", carriedSort: "id-asc" }).carryOut).toBe("last-played");
    expect(resolved({ folderId: "fav", sort: "title-asc", carriedSort: "id-asc" }).carryOut).toBe(
      "title-asc",
    );
    expect(resolved({ folderId: "random", carriedSort: "id-asc" }).carryOut).toBe("id-asc");
    const list = resolveLibraryView(route({ folderId: "by-cv", carriedSort: "id-asc" }), folders);
    expect(list).toMatchObject({ kind: "value-list", carryOut: "id-asc" });
  });
});

describe("resolveLibraryView: 値の並びの解決（今の並び → フォルダーの既定）", () => {
  const valueList = (view: ReturnType<typeof resolveLibraryView>) => {
    if (view.kind !== "value-list") throw new Error(`値一覧ではありません: ${view.kind}`);
    return view;
  };

  it("今の値の並びが無ければフォルダーの既定の値の並び", () => {
    const byCv = valueList(resolveLibraryView(route({ folderId: "by-cv" }), folders));
    const byYear = valueList(resolveLibraryView(route({ folderId: "by-year" }), folders));

    expect(byCv).toMatchObject({ groupSort: "count-desc", groupSortDeviates: false });
    expect(byYear).toMatchObject({ groupSort: "name-desc", groupSortDeviates: false });
  });

  it("今の値の並びが最優先で、既定と違えば外れている", () => {
    const view = valueList(
      resolveLibraryView(route({ folderId: "by-cv", groupSort: "last-played" }), folders),
    );

    expect(view).toMatchObject({ groupSort: "last-played", groupSortDeviates: true });
  });

  it("今の値の並びが既定と同じなら外れていない", () => {
    const view = valueList(
      resolveLibraryView(route({ folderId: "by-cv", groupSort: "count-desc" }), folders),
    );

    expect(view.groupSortDeviates).toBe(false);
  });

  it("値を選んだ作品一覧は、兄弟値の一覧に使う値の並び（今の並び → 保存済み）を持つ", () => {
    const withCurrent = resolveLibraryView(
      route({ folderId: "by-cv", group: "藤田茜", groupSort: "last-played" }),
      folders,
    );
    const saved = resolveLibraryView(route({ folderId: "by-cv", group: "藤田茜" }), folders);
    const ungrouped = resolveLibraryView(route({ folderId: "fav" }), folders);

    expect(works(withCurrent).groupSort).toBe("last-played");
    expect(works(saved).groupSort).toBe("count-desc");
    expect(works(ungrouped).groupSort).toBeNull();
  });

  it("値を選んだ作品一覧は値の並びに影響されない", () => {
    const view = resolveLibraryView(
      route({ folderId: "by-cv", group: "藤田茜", groupSort: "name-asc" }),
      folders,
    );

    expect(view.kind).toBe("works");
  });
});

describe("resolveLibraryView: seed", () => {
  it("解決後の並びが random のときだけ seed を渡す（今の並びで random にした場合）", () => {
    const view = resolveLibraryView(route({ folderId: "all", sort: "random", seed: 7 }), folders);

    expect(view.kind === "works" && view.seed).toBe(7);
  });

  it("フォルダーの既定が random のとき（ランダム）も seed を渡す", () => {
    const view = resolveLibraryView(route({ folderId: "random", seed: 9 }), folders);

    expect(view.kind === "works" && view.seed).toBe(9);
  });

  it("random でなければ seed は undefined", () => {
    const view = resolveLibraryView(route({ folderId: "all", seed: 9 }), folders);

    expect(view.kind === "works" && view.seed).toBeUndefined();
  });

  it("固定の random は、選んだ並びがあっても random のまま seed を渡す", () => {
    const view = resolveLibraryView(
      route({ folderId: "random", sort: "title-asc", seed: 9 }),
      folders,
    );

    expect(view.kind === "works" && view.seed).toBe(9);
  });
});
