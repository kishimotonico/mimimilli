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
  saveOps,
  savedQueryOf,
  defaultName,
  saveSearchDraft,
} from "../../src/features/library/model/saveSearch";
import {
  buildSmartFolder,
  defaultSmartFolders,
  queryOfCondition,
  sortOf,
} from "../helpers/smartFolders";
import { crowdedQuery, keywordQuery, tagsQuery, withKeywordText } from "../helpers/queries";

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

/** route の patch に、保存の検索条件へ足すタグ（tags）とキーワード（q）を書ける */
type Patch = Partial<LibraryRoute> & { tags?: string[]; q?: string };

function view({ tags, q, ...patch }: Patch) {
  const base = { ...createInitialAppRoute().library, seed: 1, ...patch };
  const saved = folders.find((folder) => folder.id === base.folderId)?.query ?? EMPTY_QUERY;
  const added = withKeywordText(
    {
      ...saved,
      tags: { all: [...saved.tags.all, ...tagsQuery(tags ?? []).tags.all], none: saved.tags.none },
    },
    q ?? "",
  );
  const query =
    tags === undefined && q === undefined
      ? null
      : q === undefined
        ? { ...added, keyword: saved.keyword }
        : added;
  return resolveLibraryView({ ...base, query: patch.query ?? query }, folders);
}
function works(patch: Patch): WorksView {
  const v = view(patch);
  if (v.kind !== "works") throw new Error("works ではありません");
  return v;
}

describe("saveOps", () => {
  it("絞り込みが無ければ出さない", () => {
    expect(saveOps(view({ folderId: "all" }))).toEqual([]);
    expect(saveOps(view({ folderId: "sf-own" }))).toEqual([]);
    expect(saveOps(view({ folderId: "by-cv" }))).toEqual([]);
  });

  it("すべては、条件があれば「検索を保存」だけ（戻すも上書きも出さない）。キーワードもほかの条件と同じ", () => {
    expect(saveOps(view({ folderId: "all", tags: ["ASMR"] }))).toEqual(["save"]);
    expect(saveOps(view({ folderId: "all", q: "雨" }))).toEqual(["save"]);
    expect(saveOps(view({ folderId: "all", q: "  " }))).toEqual([]);
  });

  it("ソートだけを変えても、どのビューでも出さない", () => {
    for (const folderId of ["all", "fav", "sf-own", "by-cv"]) {
      expect(saveOps(view({ folderId, sort: "title-asc" }))).toEqual([]);
    }
  });

  it("すべて以外でグループ分けなしは、条件が保存と違えば「戻す・上書き・別名で保存」。キーワードだけでも上書きを出す", () => {
    expect(saveOps(view({ folderId: "fav", tags: ["ASMR"] }))).toEqual([
      "reset",
      "overwrite",
      "saveAs",
    ]);
    expect(saveOps(view({ folderId: "sf-own", q: "雨" }))).toEqual([
      "reset",
      "overwrite",
      "saveAs",
    ]);
  });

  it("条件が空になったときは、上書きを出さず「戻す・別名で保存」", () => {
    expect(saveOps(view({ folderId: "fav", query: EMPTY_QUERY }))).toEqual(["reset", "saveAs"]);
  });

  it("値を選んだ作品一覧は「検索を保存」。条件を変えていれば前に「戻す」", () => {
    expect(saveOps(view({ folderId: "by-cv", group: "藤田" }))).toEqual(["save"]);
    expect(saveOps(view({ folderId: "sf-grouped", group: "藤田", tags: ["a"] }))).toEqual([
      "reset",
      "save",
    ]);
  });

  it("グループ分けを持つビューの値一覧は、条件が保存と違えば「戻す・別名で保存」", () => {
    expect(saveOps(view({ folderId: "by-cv", tags: ["ASMR"] }))).toEqual(["reset", "saveAs"]);
    expect(saveOps(view({ folderId: "sf-grouped", q: "雨" }))).toEqual(["reset", "saveAs"]);
    expect(saveOps(view({ folderId: "sf-grouped", q: "  " }))).toEqual([]);
  });
});

describe("保存できない検索条件", () => {
  it("条件式の子が上限に達していて、選んだ値の述語が欄に入れず extra に残ると、保存の操作は「戻す」だけ", () => {
    const v = view({ folderId: "by-year", group: "2024", query: crowdedQuery });

    expect(savedQueryOf(v).ok).toBe(false);
    expect(saveOps(v)).toEqual(["reset"]);
  });

  it("追加日が空なら述語は欄に入るので、子が100個の条件式でも保存できる", () => {
    const v = view({ folderId: "by-year", group: "2024", query: { ...crowdedQuery, added: null } });

    const saved = savedQueryOf(v);
    expect(saved.ok && saved.query.added).toEqual({ kind: "year", year: "2024" });
    expect(saveOps(v)).toEqual(["reset", "save"]);
  });

  it("NOT にあるタグの値を選んだときも、述語が extra に残って上限を超えると「戻す」だけ", () => {
    const v = view({
      folderId: "by-cv",
      group: "藤田",
      query: { ...crowdedQuery, tags: { all: [], none: [tagTerm("cv/藤田")] } },
    });

    expect(savedQueryOf(v).ok).toBe(false);
    expect(saveOps(v)).toEqual(["reset"]);
  });
});

describe("defaultName", () => {
  it("あり・なしだけの値は頭とつなげ、7日以内や範囲のように値だけで通るものは頭を除く", () => {
    const v = view({
      folderId: "all",
      query: {
        ...EMPTY_QUERY,
        bookmarked: true,
        error: false,
        lastPlayed: { kind: "missing" },
        added: { kind: "within", days: 7 },
        duration: { minMin: null, maxMin: 30 },
      },
    });

    expect(defaultName(v)).toBe("7日以内・最終再生なし・〜30分・お気に入りあり・エラーなし");
  });

  it("条件式の一部（addedYear・tag など）は、追加日を変えていなくても名前に入らない", () => {
    const extra = {
      type: "and" as const,
      children: [
        { type: "addedYear" as const, year: "2024" },
        {
          type: "or" as const,
          children: [{ type: "bookmarked" as const }, { type: "hasError" as const }],
        },
      ],
    };
    const saved = { ...EMPTY_QUERY, added: { kind: "within" as const, days: 30 }, extra };
    const base = buildSmartFolder({ id: "sf-extra", name: "条件式", query: saved });
    const v = resolveLibraryView(
      {
        ...createInitialAppRoute().library,
        seed: 1,
        folderId: "sf-extra",
        query: { ...saved, tags: tagsQuery(["x"]).tags, extra },
      },
      [...folders, base],
    );

    expect(defaultName(v)).toBe("条件式・x");
  });

  const not = (tag: string) => ({ ...tagsQuery([]), tags: { all: [], none: [tagTerm(tag)] } });

  it("元の名前・変えたチップの値。頭の種類は除き、保存にあるチップは入れない", () => {
    const fav = folders.find((folder) => folder.id === "fav")!;
    const v = view({
      folderId: "fav",
      query: {
        ...fav.query,
        keyword: keywordQuery("雨").keyword,
        tags: tagsQuery(["asmr", "癒し"]).tags,
        added: { kind: "within", days: 7 },
      },
    });

    expect(defaultName(v)).toBe("お気に入り・雨・asmr・癒し・7日以内");
  });

  it("NOT のタグは「〇〇以外」。条件式は名前に入れない", () => {
    const v = view({
      folderId: "all",
      query: {
        ...keywordQuery("耳かき"),
        tags: not("ASMR").tags,
        extra: { type: "or", children: [{ type: "bookmarked" }, { type: "hasError" }] },
      },
    });
    expect(defaultName(v)).toBe("耳かき・ASMR以外");
  });

  it("条件式だけなら、すべては空、それ以外は「〇〇（コピー）」", () => {
    const extra = {
      type: "or" as const,
      children: [{ type: "bookmarked" as const }, { type: "hasError" as const }],
    };
    expect(defaultName(view({ folderId: "all", query: { ...EMPTY_QUERY, extra } }))).toBe("");
    expect(defaultName(view({ folderId: "sf-own", query: { ...own.query, extra } }))).toBe(
      "自作（コピー）",
    );
  });
});

describe("saveSearchDraft", () => {
  it("検索語は前後の空白を落として保存し、空白だけなら text を足さない（保存は常に通る）", () => {
    const padded = saveSearchDraft(works({ folderId: "all", q: "  雨 " }));
    expect(padded.query).toEqual({ ...EMPTY_QUERY, keyword: keyword("雨") });
    const blank = saveSearchDraft(works({ folderId: "all", tags: ["asmr"], q: "   " }));
    expect(blank.query).toEqual({ ...EMPTY_QUERY, tags: { all: [tagTerm("asmr")], none: [] } });
    expect(libraryQuerySchema.safeParse(padded.query).success).toBe(true);
    expect(libraryQuerySchema.safeParse(blank.query).success).toBe(true);
  });

  it("元の条件・値・チップ・検索語を条件にまとめ、グループ分けを外し、並びを変えていなければ継承", () => {
    const draft = saveSearchDraft(
      works({
        folderId: "sf-grouped",
        group: "藤田",
        tags: ["asmr"],
        q: "雨",
      }),
    );
    expect(draft).toEqual({
      name: "藤田・雨・asmr",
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

  it("選んだ値の述語は欄へ寄せる規則で入る。欄が埋まっていれば extra に残り、含むにあるタグは捨て、NOT にあるタグは extra に残る", () => {
    const withinDays = { ...EMPTY_QUERY, added: { kind: "within" as const, days: 30 } };
    const kept = saveSearchDraft(works({ folderId: "by-year", group: "2024", query: withinDays }));
    expect(kept.query.added).toEqual({ kind: "within", days: 30 });
    expect(kept.query.extra).toEqual({ type: "addedYear", year: "2024" });

    const dropped = saveSearchDraft(works({ folderId: "by-cv", group: "藤田", tags: ["cv/藤田"] }));
    expect(dropped.query.tags.all).toEqual([tagTerm("cv/藤田")]);
    expect(dropped.query.extra).toBeNull();

    const excluded = saveSearchDraft(
      works({
        folderId: "by-cv",
        group: "藤田",
        query: { ...EMPTY_QUERY, tags: { all: [], none: [tagTerm("cv/藤田")] } },
      }),
    );
    expect(excluded.query.tags.none).toEqual([tagTerm("cv/藤田")]);
    expect(excluded.query.extra).toEqual({ type: "tag", tag: "cv/藤田" });
  });

  it("値一覧で絞り込んだときは、チップ・検索語を条件に入れ、グループ分けと値の並びを保つ", () => {
    const draft = saveSearchDraft(view({ folderId: "sf-grouped", tags: ["asmr"], q: "雨" }));
    expect(draft).toEqual({
      name: "自作グループ・雨・asmr",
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

  it("固定のビューの並びは、変えていなければ固定のまま写す", () => {
    expect(saveSearchDraft(works({ folderId: "random", q: "雨", sort: "title-asc" })).sort).toEqual(
      sortOf("random", true),
    );
  });

  it("並びを変えていればその並びを既定にする", () => {
    const draft = saveSearchDraft(works({ folderId: "all", q: "雨", sort: "title-asc" }));
    expect(draft.sort).toEqual(sortOf("title-asc"));
    expect(draft.name).toBe("雨");
  });

  it("名前はチップの末尾の値を「・」でつなぐ", () => {
    expect(saveSearchDraft(works({ folderId: "all", tags: ["cv/藤田", "asmr"] })).name).toBe(
      "藤田・asmr",
    );
  });

  it("値にスラッシュを含むタグは、最初のスラッシュより後ろ全部を名前にする", () => {
    expect(saveSearchDraft(works({ folderId: "all", tags: ["cv/a/b"] })).name).toBe("a/b");
  });
});

describe("条件式（extra）の保存", () => {
  const extra = {
    type: "or" as const,
    children: [{ type: "bookmarked" as const }, { type: "hasError" as const }],
  };

  it("上書きでも別名で保存でも、今効いている条件式をそのまま保存する", () => {
    const v = works({
      folderId: "sf-own",
      query: { ...own.query, tags: tagsQuery(["asmr", "x"]).tags, extra },
    });

    expect(overwriteChange(v).query?.extra).toEqual(extra);
    expect(saveSearchDraft(v).query.extra).toEqual(extra);
    expect(saveOps(v)).toEqual(["reset", "overwrite", "saveAs"]);
  });
});

describe("overwriteChange", () => {
  it("条件にチップと検索語を足し、このページで選んだソートも送る。名前などは送らない", () => {
    const v = works({
      folderId: "sf-own",
      tags: ["cv/藤田"],
      q: "雨",
      sort: "added-desc",
    });
    expect(isOverwritable(v)).toBe(true);
    expect(overwriteChange(v)).toEqual({
      query: {
        ...EMPTY_QUERY,
        tags: { all: [tagTerm("asmr"), tagTerm("cv/藤田")], none: [] },
        keyword: keyword("雨"),
      },
      sort: { id: "added-desc", fixed: false },
    });
  });

  it("ソートを変えていなければ送らない。固定のビューでは、変えようとしても送らない", () => {
    expect(overwriteChange(works({ folderId: "sf-own", tags: ["x"] }))).not.toHaveProperty("sort");
    const fixed = works({ folderId: "random", tags: ["x"], sort: "title-asc" });
    expect(fixed.sortFixed).toBe(true);
    expect(overwriteChange(fixed)).not.toHaveProperty("sort");
  });

  it("取り消しは、上書きが更新した検索条件とソートを上書き前の値にする", () => {
    const changed = works({ folderId: "sf-own", tags: ["x"], sort: "added-desc" });

    expect(overwriteUndoChange(changed)).toEqual({
      query: changed.folder.query,
      sort: changed.folder.sort,
    });
  });

  it("元が既定なしのソートなら、取り消しでソートは null に戻る。ソートを送らなかったときは送らない", () => {
    const noDefault = works({ folderId: "fav", tags: ["x"], sort: "title-asc" });

    expect(noDefault.folder.sort).toBeNull();
    expect(overwriteUndoChange(noDefault)).toEqual({ query: noDefault.folder.query, sort: null });
    expect(overwriteUndoChange(works({ folderId: "fav", tags: ["x"] }))).not.toHaveProperty("sort");
  });
});
