import { EMPTY_QUERY, normalizeQuery, parseKeyword, sameQuery } from "@mimimilli/shared";
import { describe, expect, it } from "vitest";
import {
  changedQuery,
  withKeyword,
  withTagTerm,
} from "../../src/entities/library/model/queryEdits";
import { queryOf, tagTerm, tagsQuery } from "../helpers/queries";

describe("withTagTerm: タグを足す操作の事前検査", () => {
  it("含むタグを足す。すでにあれば何も変えない", () => {
    const base = tagsQuery(["a"]);

    const added = withTagTerm(base, tagTerm("b"));
    expect(added.ok && added.query).toEqual(tagsQuery(["a", "b"]));
    const same = withTagTerm(base, tagTerm("a"));
    expect(same.ok && same.query).toEqual(base);
  });

  it("除外にある同じタグを足す組み合わせは、足さずに理由を返す", () => {
    const result = withTagTerm(tagsQuery([], ["ASMR"]), tagTerm("ASMR"));

    expect(result.ok).toBe(false);
    expect(!result.ok && result.message).toEqual(expect.any(String));
  });

  it("タグが80個を超える足し方は理由を返す", () => {
    const tags = Array.from({ length: 80 }, (_, i) => `t${i}`);

    expect(withTagTerm(tagsQuery(tags), tagTerm("extra")).ok).toBe(false);
    expect(withTagTerm(tagsQuery(tags.slice(1)), tagTerm("extra")).ok).toBe(true);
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
