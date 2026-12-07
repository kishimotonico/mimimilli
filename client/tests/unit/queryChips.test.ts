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
    // どの expect も、チップを作った検索条件と、isModifiedChip に渡す検索条件を同じにする
    const savedKeyword = { ...EMPTY_QUERY, keyword: [{ text: "耳かき", exclude: false }] };
    const current = { ...query, tags: { all: query.tags.all, none: [] } };
    const keywordChip = queryChips(query)[0]!;

    expect(isModifiedChip(keywordChip, query, savedKeyword)).toBe(true);
    expect(isModifiedChip(queryChips(savedKeyword)[0]!, savedKeyword, savedKeyword)).toBe(false);

    // 含むタグは、保存に同じタグがあれば付かない
    const withSavedTag = { ...savedKeyword, tags: { all: query.tags.all, none: [] } };
    expect(isModifiedChip(queryChips(current)[1]!, current, savedKeyword)).toBe(true);
    expect(isModifiedChip(queryChips(current)[1]!, current, withSavedTag)).toBe(false);

    // キーワードは shared の比べ方（読みを畳んだ集合）。かな違いでは変わらない
    const kana = { ...EMPTY_QUERY, keyword: [{ text: "ボイス", exclude: false }] };
    const hira = { ...EMPTY_QUERY, keyword: [{ text: "ぼいす", exclude: false }] };
    expect(isModifiedChip(queryChips(hira)[0]!, hira, kana)).toBe(false);
  });
});
