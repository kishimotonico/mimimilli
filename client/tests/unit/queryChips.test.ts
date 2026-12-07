import { EMPTY_QUERY } from "@mimimilli/shared";
import { describe, expect, it } from "vitest";
import { isModifiedChip, queryChips, removeChip } from "../../src/entities/library/queryChips";
import { nt } from "../helpers/tag";

const query = {
  ...EMPTY_QUERY,
  keyword: [
    { text: "耳かき", exclude: false },
    { text: "雨 の", exclude: true },
  ],
  tags: {
    all: [{ kind: "tag" as const, tag: nt("ASMR") }],
    none: [{ kind: "tag" as const, tag: nt("cv/藤田") }],
  },
  added: { kind: "within" as const, days: 7 },
  duration: { minMin: null, maxMin: 30 },
  bookmarked: true,
  extra: {
    type: "or" as const,
    children: [
      { type: "tag" as const, tag: "x" },
      { type: "tag" as const, tag: "y" },
    ],
  },
};

describe("queryChips", () => {
  it("キーワードは欄で1つ、タグは項ごと、ほかは欄の値ごとに、固定の順で並べる", () => {
    expect(queryChips(query).map((chip) => chip.field)).toEqual([
      "keyword",
      "tags",
      "tags",
      "added",
      "duration",
      "bookmarked",
      "extra",
    ]);
    expect(queryChips(EMPTY_QUERY)).toEqual([]);
  });

  it('キーワードのチップの値は formatKeyword の文字列（空白を含む語は "…"、除外は -）', () => {
    const keyword = queryChips(query)[0]!;

    expect(keyword.text).toBe('耳かき -"雨 の"');
    expect(keyword.segments).toEqual([{ kind: "value", text: '耳かき -"雨 の"' }]);
  });

  it("外すと、そのチップの分だけ検索条件が減る。キーワードは欄ごと外れる", () => {
    const chips = queryChips(query);

    expect(removeChip(query, chips[0]!).keyword).toBeNull();
    const withoutAsmr = removeChip(query, chips[1]!);
    expect(withoutAsmr.tags.all).toHaveLength(0);
    expect(withoutAsmr.tags.none).toHaveLength(1);
    const withoutBookmark = removeChip(query, chips[5]!);
    expect(withoutBookmark.bookmarked).toBeNull();
    expect(withoutBookmark.tags.all).toHaveLength(1);
  });

  it("保存と違うチップ: キーワードは欄が違えば付く。タグは保存に無い項だけ", () => {
    const saved = { ...EMPTY_QUERY, keyword: [{ text: "耳かき", exclude: false }] };
    const chips = queryChips(query);

    expect(isModifiedChip(chips[0]!, query, saved)).toBe(true);
    expect(isModifiedChip(chips[0]!, saved, saved)).toBe(false);
    expect(isModifiedChip(chips[1]!, query, saved)).toBe(true);
    // キーワードは shared の比べ方（読みを畳んだ集合）。語の並び・かな違いでは変わらない
    const kana = { ...EMPTY_QUERY, keyword: [{ text: "ボイス", exclude: false }] };
    const hira = { ...EMPTY_QUERY, keyword: [{ text: "ぼいす", exclude: false }] };
    expect(isModifiedChip(queryChips(hira)[0]!, hira, kana)).toBe(false);
    expect(
      isModifiedChip(queryChips({ ...query, tags: { all: query.tags.all, none: [] } })[1]!, query, {
        ...saved,
        tags: { all: query.tags.all, none: [] },
      }),
    ).toBe(false);
  });
});
