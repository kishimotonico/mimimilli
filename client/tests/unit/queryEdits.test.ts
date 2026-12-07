import {
  EMPTY_QUERY,
  normalizeQuery,
  normalizeTagPath,
  parseKeyword,
  sameQuery,
  type TagTerm,
} from "@mimimilli/shared";
import { describe, expect, it } from "vitest";
import {
  changedQuery,
  placeTagTerm,
  replaceTagTerm,
  withKeyword,
} from "../../src/entities/library/model/queryEdits";
import { queryOf, tagTerm, tagsQuery } from "../helpers/queries";

describe("placeTagTerm: 含む・NOT の側へタグを入れる", () => {
  const under = (path: string): TagTerm => ({ kind: "under", path: normalizeTagPath(path)! });

  it("足す側にすでにあれば何も変えない。反対側にあれば移る", () => {
    const base = tagsQuery(["a"], ["b"]);

    const same = placeTagTerm(base, tagTerm("a"), "all");
    expect(same.ok && same.query).toEqual(base);
    const moved = placeTagTerm(base, tagTerm("b"), "all");
    expect(moved.ok && moved.query).toEqual(tagsQuery(["a", "b"]));
    const movedToNone = placeTagTerm(base, tagTerm("a"), "none");
    expect(movedToNone.ok && movedToNone.query).toEqual(tagsQuery([], ["b", "a"]));
  });

  it("cv/* と cv/霧島レイ は両方置ける。同じパターンは1か所にだけ入る", () => {
    const withTag = placeTagTerm(EMPTY_QUERY, tagTerm("cv/霧島レイ"), "all");
    const both = withTag.ok ? placeTagTerm(withTag.query, under("cv"), "all") : withTag;
    expect(both.ok && both.query.tags.all).toEqual([tagTerm("cv/霧島レイ"), under("cv")]);

    const moved = both.ok ? placeTagTerm(both.query, under("cv"), "none") : both;
    expect(moved.ok && moved.query.tags).toEqual({
      all: [tagTerm("cv/霧島レイ")],
      none: [under("cv")],
    });
  });

  it("タグが80個を超える足し方は理由を返す", () => {
    const tags = Array.from({ length: 80 }, (_, i) => `t${i}`);

    expect(placeTagTerm(tagsQuery(tags), tagTerm("extra"), "all").ok).toBe(false);
    expect(placeTagTerm(tagsQuery(tags.slice(1)), tagTerm("extra"), "none").ok).toBe(true);
  });
});

describe("replaceTagTerm: タグのチップのポップオーバーの置き換え", () => {
  it("同じ側の同じ位置で置き換わり、NOT は NOT のまま", () => {
    const base = tagsQuery(["a", "b"], ["c"]);

    const all = replaceTagTerm(base, { side: "all", term: tagTerm("a") }, tagTerm("x"));
    expect(all.ok && all.query).toEqual(tagsQuery(["x", "b"], ["c"]));
    const none = replaceTagTerm(base, { side: "none", term: tagTerm("c") }, tagTerm("y"));
    expect(none.ok && none.query).toEqual(tagsQuery(["a", "b"], ["y"]));
  });

  it("置き換え先がすでに同じ側にあれば重ならず、反対側にあれば移る", () => {
    const base = tagsQuery(["a", "b"], ["c"]);

    const dup = replaceTagTerm(base, { side: "all", term: tagTerm("a") }, tagTerm("b"));
    expect(dup.ok && dup.query).toEqual(tagsQuery(["b"], ["c"]));
    const moved = replaceTagTerm(base, { side: "all", term: tagTerm("a") }, tagTerm("c"));
    expect(moved.ok && moved.query).toEqual(tagsQuery(["c", "b"]));
  });
});

describe("withKeyword", () => {
  it("空白区切りは語のAND、引用符は句として1語", () => {
    const words = withKeyword(EMPTY_QUERY, parseKeyword("耳かき 雨"));
    const phrase = withKeyword(EMPTY_QUERY, parseKeyword('"耳かき 雨"'));

    expect(words.ok && words.query.keyword?.map((t) => t.text)).toEqual(["耳かき", "雨"]);
    expect(phrase.ok && phrase.query.keyword?.map((t) => t.text)).toEqual(["耳かき 雨"]);
  });

  it("キーワードを置き換える。語が無ければ欄を外し、ほかの欄は保つ", () => {
    const base = { ...queryOf({ tags: ["a"], q: "雨" }), bookmarked: true };

    const replaced = withKeyword(base, parseKeyword("風"));
    const cleared = withKeyword(base, []);

    expect(replaced.ok && replaced.query).toEqual({
      ...queryOf({ tags: ["a"], q: "風" }),
      bookmarked: true,
    });
    expect(cleared.ok && cleared.query).toEqual({ ...tagsQuery(["a"]), bookmarked: true });
  });

  it("語が10を超える並びは理由つきで失敗する", () => {
    const many = withKeyword(
      EMPTY_QUERY,
      parseKeyword(Array.from({ length: 11 }, (_, i) => `w${i}`).join(" ")),
    );

    expect(many.ok).toBe(false);
    expect(!many.ok && many.message.length).toBeGreaterThan(0);
  });
});

describe("changedQuery: 0件の「すべて」で探すときに持っていく、保存と違う条件", () => {
  const saved = { ...tagsQuery(["a"]), bookmarked: true as boolean | null };

  it("保存と同じなら空の検索条件", () => {
    expect(sameQuery(changedQuery(saved, saved), EMPTY_QUERY)).toBe(true);
  });

  it("タグは保存に無いタグだけ、キーワードなど変わった欄は値ごと持っていく", () => {
    const current = { ...queryOf({ tags: ["a", "b"], none: ["c"], q: "雨" }), bookmarked: true };

    expect(changedQuery(saved, current)).toEqual({
      ...EMPTY_QUERY,
      keyword: current.keyword,
      tags: { all: tagsQuery(["b"]).tags.all, none: tagsQuery([], ["c"]).tags.none },
    });
  });

  it("お気に入りを外して変わった欄は、その欄の今の値（なし）を持っていく", () => {
    const current = { ...tagsQuery(["a"]), bookmarked: null };

    expect(changedQuery(saved, current)).toEqual(EMPTY_QUERY);
  });

  it("条件式は違えば全部持っていく", () => {
    const extra = {
      type: "or" as const,
      children: [
        { type: "tag" as const, tag: "x" },
        { type: "tag" as const, tag: "y" },
      ],
    };
    const current = normalizeQuery({ ...saved, extra });

    expect(changedQuery(saved, current).extra).toEqual(current.extra);
  });
});
