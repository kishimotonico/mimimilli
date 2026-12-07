// route の補正（LibraryRouteSync）と、それが保つ引き継ぎ・保存どおりの検索条件（ADR-0049）。
// ソートの引き継ぎ: 入り直しのたびに前の作品一覧のソートが渡り、既定を持つビューでは既定に変わる。
// 固定のビューと値一覧は前のソートを通す。補正の effect は冪等で、履歴を置き換えるだけ。
import { queryOf, tagsQuery } from "../helpers/queries";
import { nt } from "../helpers/tag";
import { queryChips } from "../../src/entities/library/queryChips";
import { createElement } from "react";
import { act, render, waitFor } from "@testing-library/react";
import { Provider as JotaiProvider, createStore } from "jotai";
import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { EMPTY_QUERY, INITIAL_SORT, type SmartFolder, type SortId } from "@mimimilli/shared";
import { LibraryNavigationProvider } from "../../src/entities/library/ui/LibraryNavigationProvider";
import {
  useLibraryActions,
  useLibraryViewState,
  type LibraryActions,
} from "../../src/entities/library/model/libraryNavigationHooks";
import type { ResolvedLibraryView } from "../../src/entities/library/resolveLibraryView";
import {
  LAST_SORT_STORAGE_KEY,
  readLastSort,
  writeLastSort,
} from "../../src/entities/library/lastSort";
import { libraryRouteAtom } from "../../src/entities/library/model/navigationAtoms";
import { appRouteCodec, createInitialAppRoute } from "../../src/entities/navigation/model/appRoute";
import { appRouteAtom, appRouteStore } from "../../src/entities/navigation/model/appRouteStore";
import { mockApi } from "../helpers/api";
import { clearPendingOps, pendingWrites, seedLibraryRoute } from "../helpers/route";
import { buildSmartFolder, defaultSmartFolders, seedSmartFolders } from "../helpers/smartFolders";
import { createTestQueryClient } from "../helpers/render";

const SAVED_TAGS = buildSmartFolder({
  id: "sf-tags",
  query: { ...tagsQuery(["a", "b"]), bookmarked: true },
});
const FOLDERS: SmartFolder[] = [...defaultSmartFolders(), SAVED_TAGS];

function renderLibrary(
  initial: Parameters<typeof seedLibraryRoute>[1] = {},
  beforeRender: (store: ReturnType<typeof createStore>) => void = () => {},
) {
  mockApi({ "GET /api/smart-folders": () => FOLDERS });
  const store = createStore();
  seedLibraryRoute(store, { folderId: "all", sort: null, ...initial });
  beforeRender(store);
  const queryClient = createTestQueryClient();
  seedSmartFolders(queryClient, FOLDERS);

  const seen: { view: ResolvedLibraryView | null; actions: LibraryActions | null } = {
    view: null,
    actions: null,
  };
  function Probe() {
    const state = useLibraryViewState();
    seen.view = state.foldersStatus === "ready" ? state.view : null;
    seen.actions = useLibraryActions();
    return null;
  }
  render(
    createElement(
      QueryClientProvider,
      { client: queryClient },
      createElement(
        JotaiProvider,
        { store },
        createElement(LibraryNavigationProvider, null, createElement(Probe)),
      ),
    ),
  );
  const run = (action: (actions: LibraryActions) => void) => act(() => action(seen.actions!));
  const sortNow = () => {
    const view = seen.view;
    if (view?.kind !== "works") throw new Error("作品一覧ではありません");
    return view.sort;
  };
  return { store, seen, run, sortNow };
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  localStorage.clear();
});

describe("ソートの引き継ぎ（遷移）", () => {
  it("「すべて」→最近追加→お気に入り→ランダム→お気に入りで、各段のソートが決まり、戻るとその時のソートに戻る", async () => {
    const { store, run, sortNow } = renderLibrary({ folderId: "all", carriedSort: "added-desc" });
    const entries: { url: string; entryState: unknown; sort: SortId }[] = [];
    const record = () => {
      const { url, entryState } = appRouteCodec.serialize(store.get(appRouteAtom));
      entries.push({ url, entryState, sort: sortNow() });
    };

    run((a) => a.setSort("title-asc", sortNow()));
    await waitFor(() => expect(store.get(libraryRouteAtom).carriedSort).toBe("title-asc"));
    expect(sortNow()).toBe("title-asc");
    record();

    run((a) => a.openFolder("added"));
    await waitFor(() => expect(store.get(libraryRouteAtom).carriedSort).toBe("added-desc"));
    expect(sortNow()).toBe("added-desc");
    expect(store.get(libraryRouteAtom).sort).toBeNull();
    record();

    run((a) => a.openFolder("fav"));
    expect(sortNow()).toBe("added-desc");
    record();

    run((a) => a.openFolder("random"));
    expect(sortNow()).toBe("random");
    await waitFor(() => expect(store.get(libraryRouteAtom).folderId).toBe("random"));
    expect(store.get(libraryRouteAtom).carriedSort).toBe("added-desc");

    run((a) => a.openFolder("fav"));
    expect(sortNow()).toBe("added-desc");

    // 戻る前に別のソートへ移り、引き継ぎを現在の値から区別できるようにする
    run((a) => a.openFolder("all"));
    run((a) => a.setSort("duration-desc", sortNow()));
    await waitFor(() => expect(store.get(libraryRouteAtom).carriedSort).toBe("duration-desc"));

    // 戻る: そのエントリーに書かれた sort と carriedSort が復元され、その時のソートで開く
    for (const entry of entries.toReversed()) {
      act(() => {
        store.set(
          appRouteStore.navigateAtom,
          (current) => appRouteCodec.parse(entry.url, entry.entryState).apply(current),
          { replace: true },
        );
      });
      expect(sortNow()).toBe(entry.sort);
    }
  });

  it("ランダムを選んでいたら、次のビューへもランダムが渡り、入り直すと新しい seed になる", async () => {
    const { store, run, sortNow } = renderLibrary({ folderId: "all" });

    run((a) => a.setSort("random", sortNow()));
    await waitFor(() => expect(store.get(libraryRouteAtom).carriedSort).toBe("random"));
    const seedBefore = store.get(libraryRouteAtom).seed;

    run((a) => a.openFolder("fav"));

    expect(sortNow()).toBe("random");
    expect(store.get(libraryRouteAtom).seed).not.toBe(seedBefore);
  });

  it("値一覧を通っても、前の作品一覧のソートが渡る", async () => {
    const { store, run, sortNow } = renderLibrary({ folderId: "all" });
    run((a) => a.setSort("title-asc", sortNow()));
    await waitFor(() => expect(store.get(libraryRouteAtom).carriedSort).toBe("title-asc"));

    run((a) => a.openFolder("by-cv"));
    expect(store.get(libraryRouteAtom).carriedSort).toBe("title-asc");
    run((a) => a.openFolder("fav"));

    expect(sortNow()).toBe("title-asc");
  });

  it("固定のビューではソートを変えられず、固定のソートは次のビューへ渡さない", async () => {
    const { store, run, seen, sortNow } = renderLibrary({ folderId: "all", carriedSort: "id-asc" });

    run((a) => a.openFolder("random"));
    expect(sortNow()).toBe("random");
    expect(seen.view).toMatchObject({ kind: "works", sortFixed: true, carryOut: "id-asc" });
    await waitFor(() => expect(store.get(libraryRouteAtom).folderId).toBe("random"));
    expect(store.get(libraryRouteAtom).carriedSort).toBe("id-asc");

    run((a) => a.openFolder("fav"));
    expect(sortNow()).toBe("id-asc");
  });
});

describe("carriedSort の補正", () => {
  it("引き継ぎが表示中のビューの carryOut とずれていたら、履歴を置き換える補正が1回だけ走って止まる", async () => {
    const changes: unknown[] = [];
    const { store, seen } = renderLibrary({ folderId: "added", carriedSort: "title-asc" }, (s) => {
      let previous = s.get(appRouteAtom).library.carriedSort;
      s.sub(appRouteAtom, () => {
        const next = s.get(appRouteAtom).library.carriedSort;
        if (next !== previous) changes.push(next);
        previous = next;
      });
    });

    await waitFor(() => expect(store.get(libraryRouteAtom).carriedSort).toBe("added-desc"));
    // 補正のあとに解決し直しても、もう一度補正は走らない
    act(() => {
      seedLibraryRoute(store, { query: queryOf({ q: "x" }) });
      seedLibraryRoute(store, { query: queryOf({ q: "" }) });
    });
    await act(async () => {});

    expect(changes).toEqual(["added-desc"]);
    expect(store.get(libraryRouteAtom).carriedSort).toBe("added-desc");
    expect(seen.view?.carriedSort).toBe("added-desc");
  });

  it("補正は履歴を置き換えるだけで、エントリーを増やさない", async () => {
    const { store } = renderLibrary({ folderId: "added", carriedSort: "title-asc" });
    clearPendingOps(store);
    seedLibraryRoute(store, { carriedSort: "title-asc" });
    clearPendingOps(store);

    await waitFor(() => expect(store.get(libraryRouteAtom).carriedSort).toBe("added-desc"));

    expect(pendingWrites(store)).toEqual(["replace"]);
  });

  it("ずれていなければ何も書かない", async () => {
    const { store } = renderLibrary({ folderId: "fav", carriedSort: "title-asc" });
    clearPendingOps(store);

    await act(async () => {});

    expect(pendingWrites(store)).toEqual([]);
  });
});

describe("最後に使ったソート（localStorage）", () => {
  it("作品一覧で固定でないビューのソートを残す", async () => {
    const { run, sortNow } = renderLibrary({ folderId: "fav", carriedSort: "title-asc" });

    await waitFor(() => expect(localStorage.getItem(LAST_SORT_STORAGE_KEY)).toBe("title-asc"));
    run((a) => a.setSort("id-asc", sortNow()));

    await waitFor(() => expect(localStorage.getItem(LAST_SORT_STORAGE_KEY)).toBe("id-asc"));
  });

  it("固定のビューでは書かない", async () => {
    renderLibrary({ folderId: "random", carriedSort: "id-asc" });
    await act(async () => {});

    expect(localStorage.getItem(LAST_SORT_STORAGE_KEY)).toBeNull();
  });

  it("値一覧では書かない", async () => {
    renderLibrary({ folderId: "by-cv", carriedSort: "id-asc" });
    await act(async () => {});

    expect(localStorage.getItem(LAST_SORT_STORAGE_KEY)).toBeNull();
  });

  it("読むときは、無い値・壊れた値・使えないストレージを INITIAL_SORT にする", () => {
    expect(readLastSort()).toBe(INITIAL_SORT);
    localStorage.setItem(LAST_SORT_STORAGE_KEY, "nope");
    expect(readLastSort()).toBe(INITIAL_SORT);
    writeLastSort("title-desc");
    expect(readLastSort()).toBe("title-desc");
    expect(
      readLastSort({
        getItem: () => {
          throw new Error("denied");
        },
      }),
    ).toBe(INITIAL_SORT);
  });
});

describe("引き継ぎの初期値", () => {
  it("起動時・URL を直接開いたときの carriedSort は、最後に使ったソート。無ければ INITIAL_SORT", () => {
    expect(createInitialAppRoute().library.carriedSort).toBe(INITIAL_SORT);

    writeLastSort("duration-desc");

    expect(createInitialAppRoute().library.carriedSort).toBe("duration-desc");
    expect(
      appRouteCodec.parse("/library/fav", undefined).apply(createInitialAppRoute()).library,
    ).toMatchObject({ folderId: "fav", carriedSort: "duration-desc" });
  });
});

describe("保存どおりの検索条件（query を null に戻す補正）", () => {
  const urlOf = (store: ReturnType<typeof createStore>) =>
    appRouteCodec.serialize(store.get(appRouteAtom)).url;
  const savedAdded = FOLDERS.find((folder) => folder.id === "added")!.query;

  it("route の検索条件が保存と同じなら、履歴を置き換える補正が1回だけ走って null に戻り、URL から欄が消える", async () => {
    const queries: unknown[] = [];
    const { store } = renderLibrary({ folderId: "added", carriedSort: "added-desc" }, (s) => {
      seedLibraryRoute(s, { query: { ...savedAdded }, groupByKey: "" });
      expect(urlOf(s)).toContain("added=30d");
      clearPendingOps(s);
      let previous = s.get(appRouteAtom).library.query;
      s.sub(appRouteAtom, () => {
        const next = s.get(appRouteAtom).library.query;
        if (next !== previous) queries.push(next);
        previous = next;
      });
    });

    await waitFor(() => expect(store.get(libraryRouteAtom).query).toBeNull());
    await act(async () => {});

    expect(queries).toEqual([null]);
    expect(pendingWrites(store)).toEqual(["replace"]);
    expect(urlOf(store)).toBe("/library/added");
  });

  it("引き継ぎと検索条件の両方がずれていても、補正は1回の置き換えで、互いに書き合わず止まる", async () => {
    const { store } = renderLibrary({ folderId: "added", carriedSort: "title-asc" }, (s) => {
      seedLibraryRoute(s, { query: { ...savedAdded }, groupByKey: "" });
      clearPendingOps(s);
    });

    await waitFor(() => expect(store.get(libraryRouteAtom).query).toBeNull());
    await act(async () => {});

    expect(store.get(libraryRouteAtom).carriedSort).toBe("added-desc");
    expect(pendingWrites(store)).toEqual(["replace"]);
  });

  it("保存と違う検索条件は動かさない", async () => {
    const { store } = renderLibrary({ folderId: "added", query: queryOf({ q: "雨" }) });
    clearPendingOps(store);

    await act(async () => {});

    expect(store.get(libraryRouteAtom).query).toEqual(queryOf({ q: "雨" }));
    expect(pendingWrites(store)).toEqual([]);
  });

  it("保存のタグを × で外すと、not= ではなく保存の条件から外した形（tag= が減り、ほかの欄は残る）の URL になる", async () => {
    const { store, seen, run } = renderLibrary({ folderId: "sf-tags" });
    const chip = (text: string) => queryChips(seen.view!.query).find((item) => item.text === text)!;

    run((a) => a.removeChip(chip("a")));
    expect(urlOf(store)).toBe("/library/sf-tags?tag=b&fav=1");
    expect(urlOf(store)).not.toContain("not=");

    run((a) => a.removeChip(chip("b")));
    expect(urlOf(store)).toBe("/library/sf-tags?fav=1");
  });

  it("保存の条件を全部外すと ?none になり、保存どおりに戻すと null で URL の欄が消える", async () => {
    const { store, seen, run } = renderLibrary({ folderId: "sf-tags" });
    const chips = () => queryChips(seen.view!.query);

    while (chips().length > 0) run((a) => a.removeChip(chips()[0]!));
    expect(urlOf(store)).toBe("/library/sf-tags?none");
    expect(store.get(libraryRouteAtom).query).toEqual(EMPTY_QUERY);

    run((a) => a.restoreField("tags"));
    run((a) => a.restoreField("bookmarked"));
    expect(store.get(libraryRouteAtom).query).toBeNull();
    expect(urlOf(store)).toBe("/library/sf-tags");
  });

  it("外したタグを足し直して保存と同じ集合になれば null に戻る（並びの違いは同じ）", async () => {
    const { store, seen, run } = renderLibrary({ folderId: "sf-tags" });
    run((a) => a.removeChip(queryChips(seen.view!.query)[0]!));
    expect(store.get(libraryRouteAtom).query).not.toBeNull();

    run((a) => a.placeTag({ kind: "tag", tag: nt("a") }, "all"));

    expect(store.get(libraryRouteAtom).query).toBeNull();
    expect(urlOf(store)).toBe("/library/sf-tags");
  });

  it("保存済みの条件がチップの文言で出る（最近追加の追加日・お気に入り）", () => {
    const { seen } = renderLibrary({ folderId: "added" });
    expect(queryChips(seen.view!.query).map((chip) => chip.text)).toEqual(["追加日: 30日以内"]);

    const fav = renderLibrary({ folderId: "fav" });
    expect(queryChips(fav.seen.view!.query).map((chip) => chip.text)).toEqual(["お気に入り: あり"]);
  });
});
