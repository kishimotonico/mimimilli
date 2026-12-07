import { describe, expect, it } from "vitest";
import { EMPTY_QUERY, libraryQuerySchema, type LibraryQuery } from "@mimimilli/shared";
import { resolveLibraryView, type WorksView } from "../../src/entities/library/resolveLibraryView";
import {
  createInitialAppRoute,
  type LibraryRoute,
} from "../../src/entities/navigation/model/appRoute";
import {
  isOverwritable,
  overwriteChange,
  overwriteUndoChange,
  saveOffer,
  saveSearchDraft,
} from "../../src/features/library/model/saveSearch";
import {
  buildSmartFolder,
  defaultSmartFolders,
  queryOfCondition,
  sortOf,
} from "../helpers/smartFolders";
import { nts } from "../helpers/tag";

const tagTerm = (tag: string) => ({ kind: "tag" as const, tag: tag as never });
const keyword = (text: string) => [{ text, exclude: false }];

const own = buildSmartFolder({
  id: "sf-own",
  name: "自作",
  query: queryOfCondition({ type: "and", children: [{ type: "tag", tag: "asmr" }] }),
  sort: sortOf("title-asc"),
});
const ownGrouped = buildSmartFolder({
  id: "sf-grouped",
  name: "自作グループ",
  query: queryOfCondition({ type: "and", children: [{ type: "bookmarked" }] }),
  groupBy: { kind: "prefix", prefix: "cv" },
});
const folders = [...defaultSmartFolders(), own, ownGrouped];

function view(patch: Partial<LibraryRoute>) {
  const route = { ...createInitialAppRoute().library, seed: 1, ...patch };
  return resolveLibraryView(route, folders);
}
function works(patch: Partial<LibraryRoute>): WorksView {
  const v = view(patch);
  if (v.kind !== "works") throw new Error("works ではありません");
  return v;
}

describe("saveOffer", () => {
  it("絞り込みが無ければ出さない", () => {
    expect(saveOffer(view({ folderId: "all" }))).toBeNull();
    expect(saveOffer(view({ folderId: "sf-own" }))).toBeNull();
    expect(saveOffer(view({ folderId: "by-cv" }))).toBeNull();
  });

  it("すべては、チップか検索語があれば「検索を保存」で、上書きは出さない", () => {
    expect(saveOffer(view({ folderId: "all", selectedTags: nts(["ASMR"]) }))).toBe("save");
    expect(saveOffer(view({ folderId: "all", q: "雨" }))).toBe("save");
    expect(saveOffer(view({ folderId: "all", q: "  " }))).toBeNull();
    expect(saveOffer(view({ folderId: "sf-own", q: " \u3000" }))).toBeNull();
    expect(saveOffer(view({ folderId: "all", sort: "title-asc" }))).toBeNull();
  });

  it("既定のスマートフォルダーも自作と同じく、チップを足すか並びを変えると「上書き」", () => {
    expect(saveOffer(view({ folderId: "fav", selectedTags: nts(["ASMR"]) }))).toBe("overwrite");
    expect(saveOffer(view({ folderId: "fav", sort: "title-asc" }))).toBe("overwrite");
  });

  it("グループ分けを持つ自作は値を選んでいれば「検索を保存」で、上書きは出さない", () => {
    expect(
      saveOffer(view({ folderId: "sf-grouped", group: "藤田", selectedTags: nts(["a"]) })),
    ).toBe("save");
    expect(saveOffer(view({ folderId: "by-cv", group: "藤田" }))).toBe("save");
  });

  it("値一覧は、チップか検索語があれば「検索を保存」で、上書きは出さない", () => {
    expect(saveOffer(view({ folderId: "by-cv", selectedTags: nts(["ASMR"]) }))).toBe("save");
    expect(saveOffer(view({ folderId: "sf-grouped", q: "雨" }))).toBe("save");
    expect(saveOffer(view({ folderId: "sf-grouped", q: "  " }))).toBeNull();
  });

  it("自作でグループ分けなしは、チップか並びの変更で上書き、検索語だけなら「検索を保存」", () => {
    expect(saveOffer(view({ folderId: "sf-own", selectedTags: nts(["ASMR"]) }))).toBe("overwrite");
    expect(saveOffer(view({ folderId: "sf-own", sort: "added-desc" }))).toBe("overwrite");
    expect(saveOffer(view({ folderId: "sf-own", q: "雨" }))).toBe("save");
    expect(saveOffer(view({ folderId: "sf-own", sort: "title-asc" }))).toBeNull();
  });
});

describe("saveSearchDraft", () => {
  it("検索語は前後の空白を落として保存し、空白だけなら text を足さない（保存は常に通る）", () => {
    const padded = saveSearchDraft(works({ folderId: "all", q: "  雨 " }));
    expect(padded.query).toEqual({ ...EMPTY_QUERY, keyword: keyword("雨") });
    const blank = saveSearchDraft(
      works({ folderId: "all", selectedTags: nts(["asmr"]), q: "   " }),
    );
    expect(blank.query).toEqual({ ...EMPTY_QUERY, tags: { all: [tagTerm("asmr")], none: [] } });
    expect(libraryQuerySchema.safeParse(padded.query).success).toBe(true);
    expect(libraryQuerySchema.safeParse(blank.query).success).toBe(true);
  });

  it("元の条件・値・チップ・検索語を条件にまとめ、グループ分けを外し、並びを変えていなければ継承", () => {
    const draft = saveSearchDraft(
      works({
        folderId: "sf-grouped",
        group: "藤田",
        selectedTags: nts(["asmr"]),
        q: "雨",
      }),
    );
    expect(draft).toEqual({
      name: "藤田",
      query: {
        ...EMPTY_QUERY,
        bookmarked: true,
        tags: { all: [tagTerm("asmr"), tagTerm("cv/藤田")], none: [] },
        keyword: keyword("雨"),
      } satisfies LibraryQuery,
      sort: null,
      groupBy: null,
      groupSort: null,
    });
    expect(libraryQuerySchema.safeParse(draft.query).success).toBe(true);
  });

  it("追加年を選んだ一覧の保存は、その年を added の欄に入れ、グループ分けを外す", () => {
    const draft = saveSearchDraft(works({ folderId: "by-year", group: "2025" }));
    expect(draft.query).toEqual({ ...EMPTY_QUERY, added: { kind: "year", year: "2025" } });
    expect(draft.groupBy).toBeNull();
    expect(draft.groupSort).toBeNull();
  });

  it("値一覧で絞り込んだときは、チップ・検索語を条件に入れ、グループ分けと値の並びを保つ", () => {
    const draft = saveSearchDraft(
      view({ folderId: "sf-grouped", selectedTags: nts(["asmr"]), q: "雨" }),
    );
    expect(draft).toEqual({
      name: "asmr",
      query: {
        ...EMPTY_QUERY,
        bookmarked: true,
        tags: { all: [tagTerm("asmr")], none: [] },
        keyword: keyword("雨"),
      },
      sort: ownGrouped.sort,
      groupBy: { kind: "prefix", prefix: "cv" },
      groupSort: ownGrouped.groupSort,
    });
    expect(libraryQuerySchema.safeParse(draft.query).success).toBe(true);
  });

  it("値一覧で値の並びを変えていれば、その並びで保存する", () => {
    const draft = saveSearchDraft(view({ folderId: "sf-grouped", q: "雨", groupSort: "name-asc" }));
    expect(draft.groupBy).toEqual({ kind: "prefix", prefix: "cv" });
    expect(draft.groupSort).toBe("name-asc");
  });

  it("並びを変えていなければ元の既定の並びを写す", () => {
    expect(saveSearchDraft(works({ folderId: "recent", q: "雨" })).sort).toEqual(
      sortOf("last-played"),
    );
    expect(saveSearchDraft(works({ folderId: "random", q: "雨" })).sort).toEqual(
      sortOf("random", true),
    );
    expect(saveSearchDraft(works({ folderId: "fav", q: "雨" })).sort).toBeNull();
    expect(saveSearchDraft(works({ folderId: "all", q: "雨" })).sort).toBeNull();
  });

  it("並びを変えていればその並びを既定にする", () => {
    const draft = saveSearchDraft(works({ folderId: "all", q: "雨", sort: "title-asc" }));
    expect(draft.sort).toEqual(sortOf("title-asc"));
    expect(draft.name).toBe("雨");
  });

  it("名前はチップの末尾の値を「・」でつなぐ", () => {
    expect(
      saveSearchDraft(works({ folderId: "all", selectedTags: nts(["cv/藤田", "asmr"]) })).name,
    ).toBe("藤田・asmr");
  });

  it("値にスラッシュを含むタグは、最初のスラッシュより後ろ全部を名前にする", () => {
    expect(saveSearchDraft(works({ folderId: "all", selectedTags: nts(["cv/a/b"]) })).name).toBe(
      "a/b",
    );
  });
});

describe("overwriteChange", () => {
  it("条件にチップと検索語を足し、並びを変えていればそれを既定の並びにする。名前などは送らない", () => {
    const v = works({
      folderId: "sf-own",
      selectedTags: nts(["cv/藤田"]),
      q: "雨",
      sort: "added-desc",
    });
    expect(isOverwritable(v)).toBe(true);
    const change = overwriteChange(v);
    expect(change).toEqual({
      query: {
        ...EMPTY_QUERY,
        tags: { all: [tagTerm("asmr"), tagTerm("cv/藤田")], none: [] },
        keyword: keyword("雨"),
      },
      sort: sortOf("added-desc"),
    });
  });

  it("並びを変えていなければ既定の並びは送らない", () => {
    const v = works({ folderId: "sf-own", selectedTags: nts(["x"]) });
    expect(overwriteChange(v)).not.toHaveProperty("sort");
  });

  it("取り消しは、上書きが更新した項目だけを上書き前の値にする", () => {
    const changed = works({ folderId: "sf-own", selectedTags: nts(["x"]), sort: "added-desc" });
    const kept = works({ folderId: "sf-own", selectedTags: nts(["x"]) });

    expect(overwriteUndoChange(changed)).toEqual({
      query: changed.folder.query,
      sort: sortOf("title-asc"),
    });
    expect(overwriteUndoChange(kept)).not.toHaveProperty("sort");
  });
});
