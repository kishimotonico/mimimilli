import { describe, expect, it } from "vitest";
import { queryOf } from "../helpers/queries";
import {
  createInitialAppRoute,
  appRouteCodec,
  type AppRoute,
} from "../../src/entities/navigation/model/appRoute";

const BASE_ROUTE = createInitialAppRoute();

function roundTrip(route: AppRoute, base: AppRoute = BASE_ROUTE): AppRoute {
  const { url, entryState } = appRouteCodec.serialize(route);
  return appRouteCodec.parse(url, structuredClone(entryState)).apply(base);
}

const libraryRoute: AppRoute = {
  ...BASE_ROUTE,
  mode: "library",
  library: {
    ...BASE_ROUTE.library,
    query: queryOf({ tags: ["cv/水瀬なずな"] }),
    selectedWorkId: "RJ01234567",
    sort: "title-asc",
    carriedSort: "last-played",
    groupSort: "name-desc",
    seed: 4242,
  },
  layer: { kind: "focus" },
};

describe("appRouteCodec", () => {
  it("sort・carriedSort・groupSort・seed は URL に出さず、層は履歴エントリーの状態にだけ書く", () => {
    const { url, entryState } = appRouteCodec.serialize(libraryRoute);

    expect(url).not.toMatch(/sort|seed|last-played/);
    expect(url).not.toMatch(/np/);
    expect(entryState).toEqual({
      sort: "title-asc",
      carriedSort: "last-played",
      groupSort: "name-desc",
      seed: 4242,
      layer: { kind: "focus" },
    });
  });

  it("作品ページ・ファイルのエントリーには sort・seed を書かない", () => {
    const layer = libraryRoute.layer;
    expect(appRouteCodec.serialize({ ...libraryRoute, mode: "files" }).entryState).toEqual({
      layer,
    });
    expect(
      appRouteCodec.serialize({ ...libraryRoute, mode: "workPage", workId: "RJ01234567" })
        .entryState,
    ).toEqual({ layer });
  });

  it("URL と履歴エントリーの状態から同じ route を読み戻す", () => {
    expect(roundTrip(libraryRoute)).toEqual(libraryRoute);
  });

  it("作品ページ・ファイルのエントリーでは sort・seed を読み戻さず現在値を保ち、層は履歴エントリーの状態から読む", () => {
    const current: AppRoute = {
      ...libraryRoute,
      library: { ...libraryRoute.library, sort: "added-asc", groupSort: "count-asc", seed: 7 },
      layer: null,
    };
    const entryState = {
      sort: "title-asc",
      groupSort: "name-desc",
      seed: 4242,
      layer: libraryRoute.layer,
    };

    for (const url of ["/work/RJ99999999", "/files/dlsite"]) {
      const restored = appRouteCodec.parse(url, entryState).apply(current);
      expect(restored.library).toMatchObject({
        sort: "added-asc",
        groupSort: "count-asc",
        seed: 7,
      });
      expect(restored.layer).toEqual(libraryRoute.layer);
    }
  });

  it("履歴エントリーの groupSort は null を含め読み戻し、読めない値なら現在値を保つ", () => {
    const groupSortOf = (groupSort: unknown) =>
      appRouteCodec.parse("/library/all", { sort: null, groupSort, seed: 1 }).apply(libraryRoute)
        .library.groupSort;

    expect(groupSortOf("last-played")).toBe("last-played");
    expect(groupSortOf(null)).toBeNull();
    for (const invalid of ["name", "random", 1]) expect(groupSortOf(invalid)).toBe("name-desc");
  });

  it("履歴エントリーの seed がサーバー契約の範囲（0〜0x7fffffff の整数）外なら現在値を保つ", () => {
    const seedOf = (seed: unknown) =>
      appRouteCodec.parse("/library/all", { sort: null, seed }).apply(libraryRoute).library.seed;

    expect(seedOf(0)).toBe(0);
    expect(seedOf(0x7fffffff)).toBe(0x7fffffff);
    for (const seed of [-1, 0x80000000, 1.5, "7", null]) expect(seedOf(seed)).toBe(4242);
  });

  it("層は履歴エントリーの状態から読み、書かれていない・読めなければ開かない", () => {
    const opened = (entryState: unknown) =>
      appRouteCodec.parse("/library/all", entryState).apply(libraryRoute).layer;

    expect(opened({ layer: { kind: "focus" } })).toEqual({ kind: "focus" });
    expect(opened(undefined)).toBeNull();
    expect(opened({ layer: null })).toBeNull();
    expect(opened({ layer: { kind: "other" } })).toBeNull();
  });

  it("ライブラリ(X) → 作品ページ → 戻る → 並びをYへ変更 → 進む → 戻る、でYが保たれる", () => {
    const staleDetailEntry = { sort: "title-asc", seed: 4242, layer: null };
    const changed: AppRoute = {
      ...libraryRoute,
      layer: null,
      library: { ...libraryRoute.library, sort: "added-asc" },
    };

    const detail = appRouteCodec.parse("/work/RJ01", staleDetailEntry).apply(changed);
    expect(detail.mode).toBe("workPage");
    expect(detail.library.sort).toBe("added-asc");

    const { url, entryState } = appRouteCodec.serialize(changed);
    const back = appRouteCodec.parse(url, entryState).apply(detail);
    expect(back.mode).toBe("library");
    expect(back.library.sort).toBe("added-asc");
  });

  it("sort が null（既定）も往復する", () => {
    const route: AppRoute = { ...libraryRoute, library: { ...libraryRoute.library, sort: null } };
    expect(roundTrip(route).library.sort).toBeNull();
  });

  it("引き継いだ並びも履歴エントリーの状態から読み戻し、読めなければ現在の値を保つ", () => {
    const entry = { sort: null, carriedSort: "id-asc", groupSort: null, seed: 1, layer: null };
    expect(appRouteCodec.parse("/library/all", entry).apply(libraryRoute).library.carriedSort).toBe(
      "id-asc",
    );
    expect(
      appRouteCodec.parse("/library/all", { ...entry, carriedSort: "nope" }).apply(libraryRoute)
        .library.carriedSort,
    ).toBe("last-played");
  });

  it("履歴エントリーの状態が無ければ、現在の seed と並びを保つ", () => {
    const current: AppRoute = { ...libraryRoute, layer: null };
    const restored = appRouteCodec.parse("/library/all", undefined).apply(current);
    expect(restored.library).toMatchObject({ sort: "title-asc", seed: 4242 });
  });

  it("読めない項目は現在の値を保つ", () => {
    const restored = appRouteCodec
      .parse("/library/all", { sort: "nope", seed: "x" })
      .apply(libraryRoute);
    expect(restored.library).toMatchObject({
      sort: "title-asc",
      seed: 4242,
      carriedSort: "last-played",
    });
  });
});
